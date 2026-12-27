#!/usr/bin/env node
// Synchronise plugin_files/ avec les fichiers embarqués dans l'export SQL du plug-in.
//   node tools/plugin.mjs extract  export SQL -> plugin_files/ (après un export depuis App Builder)
//   node tools/plugin.mjs build    minifie script.js et style.css, puis plugin_files/ -> export SQL
//   node tools/plugin.mjs check    échoue si l'export SQL et plugin_files/ divergent
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sqlPath = join(root, 'template_component_plugin_kanban_board.sql');
const filesDir = join(root, 'plugin_files');
const BYTES_PER_LINE = 100;

const FILE_BLOCK = new RegExp(
    String.raw`(begin\nwwv_flow_imp\.g_varchar2_table := wwv_flow_imp\.empty_varchar2_table;\n)` +
    String.raw`((?:wwv_flow_imp\.g_varchar2_table\(\d+\) := '[0-9A-F]*';\n)+)` +
    String.raw`(end;\n/\nbegin\nwwv_flow_imp_shared\.create_plugin_file\([^;]*?,p_file_name=>'([^']+)')`, 'g');

const decode = lines =>
    Buffer.from([...lines.matchAll(/:= '([0-9A-F]*)'/g)].map(m => m[1]).join(''), 'hex');

function encode(buffer) {
    let out = '';
    for (let i = 0, n = 1; i < buffer.length; i += BYTES_PER_LINE, n++) {
        const hex = buffer.subarray(i, i + BYTES_PER_LINE).toString('hex').toUpperCase();
        out += `wwv_flow_imp.g_varchar2_table(${n}) := '${hex}';\n`;
    }
    return out;
}

function eachFile(sql, callback) {
    let count = 0;
    const result = sql.replace(FILE_BLOCK, (all, head, lines, tail, name) => {
        count++;
        const replacement = callback(basename(name), decode(lines));
        return replacement ? head + encode(replacement) + tail : all;
    });
    const expected = (sql.match(/create_plugin_file\(/g) || []).length;
    if (count === 0 || count !== expected) {
        throw new Error(`${count} fichier(s) reconnu(s) sur ${expected} dans l'export SQL`);
    }
    return result;
}

async function minify() {
    const { minify: terser } = await import('terser');
    const { default: CleanCSS } = await import('clean-css');
    const js = await terser(readFileSync(join(filesDir, 'script.js'), 'utf8'), { format: { ascii_only: true } });
    writeFileSync(join(filesDir, 'script.min.js'), js.code);
    const css = new CleanCSS({}).minify(readFileSync(join(filesDir, 'style.css'), 'utf8'));
    if (css.errors.length) throw new Error(css.errors.join('\n'));
    writeFileSync(join(filesDir, 'style.min.css'), css.styles);
}

const command = process.argv[2];
const sql = readFileSync(sqlPath, 'utf8');

if (command === 'extract') {
    eachFile(sql, (name, content) => { writeFileSync(join(filesDir, name), content); });
} else if (command === 'build') {
    await minify();
    let changed = 0;
    let out = eachFile(sql, (name, content) => {
        const source = readFileSync(join(filesDir, name));
        if (source.equals(content)) return null;
        changed++;
        return source;
    });
    if (changed) {
        // APEX met cette version dans l'URL des fichiers : sans elle, les navigateurs gardent l'ancien cache.
        out = out.replace(/(,p_files_version=>)(\d+)/, (_, key, v) => key + (Number(v) + 1));
        writeFileSync(sqlPath, out);
    }
    console.log(`${changed} fichier(s) mis à jour dans l'export SQL`);
} else if (command === 'check') {
    const stale = [];
    eachFile(sql, (name, content) => {
        if (!readFileSync(join(filesDir, name)).equals(content)) stale.push(name);
    });
    if (stale.length) {
        console.error(`Export SQL périmé pour : ${stale.join(', ')}. Lancer « npm run build ».`);
        process.exit(1);
    }
    console.log('Export SQL et plugin_files identiques');
} else {
    console.error('Usage : node tools/plugin.mjs extract|build|check');
    process.exit(2);
}
