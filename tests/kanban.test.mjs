// Teste script.min.js dans Chromium, avec une simulation minimale d'APEX (apex.server, tableModelView).
// Ne remplace pas un essai dans une vraie instance APEX.
// KANBAN_SCRIPT=chemin permet de tester un autre fichier ; CHROMIUM_PATH un autre navigateur.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const file = name => new URL(`../plugin_files/${name}`, import.meta.url).pathname;
const script = process.env.KANBAN_SCRIPT || file('script.min.js');
const sql = readFileSync(new URL('../template_component_plugin_kanban_board.sql', import.meta.url), 'utf8');

const card = (id, status) =>
    `<div id="c_${id.replace(/\W/g, '_')}" relocationneed class="kb-card kb-items" style="display:none" datastatus="${status}" data-id="${id}">
       <div class="card-header"><i></i></div><div class="card-content"><span class="card-title">${id}</span></div></div>`;
const group = (id, cards) =>
    `<div class="reportgroup s-g-row kb-row" data-group-id="${id}">
       <div class="kb-col kb-group-region"><div class="kb-card kb-group-card">
         <div class="kb-collapsable kb-collapse">v</div><div class="kb-collapsable kb-expand" style="display:none">^</div>
         <div class="card-header"></div><div class="card-content"><p class="title">${id}</p></div><div class="card-footer">f</div></div></div>
       ${['TODO', 'DONE'].map(s => `<div class="kb-col kb-item-region"><div class="kb-col-content"><div class="kb-item-container" datastatus="${s}"></div></div></div>`).join('')}
       ${cards.map(c => card(...c)).join('')}</div>`;
const board = (id, groups) =>
    `<div id="${id}" class="s-g-container" dropitemajax="MOVE" dropgroupajax="MOVE_GROUP"><div class="s-g-row kb-row">
       <div class="kb-col kb-col-header" parentheaderid="TODO" card-icon="fa-todo" card-icon-color="rgb(1, 1, 1)"></div>
       <div class="kb-col kb-col-header" parentheaderid="DONE" card-icon="fa-done" card-icon-color="rgb(2, 2, 2)"></div></div>
       <div class="body"><div class="s-g-row kb-group-container">${groups}</div></div></div>`;

let browser, page, errors;

before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }); });
after(() => browser.close());

beforeEach(async () => {
    errors = [];
    page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<!doctype html><body>' +
        board('b1', group('G 1', [['a', 'TODO'], ['b', 'TODO'], ['c', 'TODO'], ['d 4]', 'TODO'], ['x', 'DONE']]) + group('G2', [['y', 'TODO']])) +
        board('b2', group('G3', [['z', 'TODO']])));
    for (const css of ['style.css', 'responsive-grid.css', 'dragula.css']) await page.addStyleTag({ path: file(css) });
    await page.addScriptTag({ path: require.resolve('jquery') });
    await page.evaluate(() => {
        window.calls = []; window.events = []; window.models = {};
        window.apex = {
            jQuery: window.jQuery, gPageContext$: jQuery(document), debug: { warn() {} },
            server: { process: (name, data, options) => { calls.push({ name, data, options }); } }
        };
        // Comme en APEX : un modèle non modifiable refuse les écritures, et getModel peut renvoyer un autre objet
        window.createModel = (rows, options = {}) => {
            const opts = { editable: false, trackChanges: true, ...options };
            let changes = [];
            return {
                rows, changes: () => changes,
                getOption: n => opts[n], setOption: (n, v) => { opts[n] = v; },
                getRecordValue: (r, c) => rows[r]?.[c],
                setRecordValue(r, c, v) {
                    if (!opts.editable) throw new Error('model not editable');
                    if (!rows[r]) throw new Error('no record ' + r);
                    rows[r][c] = v;
                    // Constaté en APEX 26.2 : la vue remplace l'élément de la carte par le contenu du modèle
                    if (c === 'APEX$ROW_CONTENT') {
                        jQuery('.kb-items').filter((i, e) => e.dataset.id === r).first().replaceWith(v);
                    }
                    if (opts.trackChanges) changes.push(r);
                },
                clearChanges() { changes = []; }
            };
        };
        window.rowsOf = $view => Object.fromEntries($view.find('.kb-items').get().map(el =>
            [el.dataset.id, { APEX$CONTROL_BREAK_VALUE: el.closest('.reportgroup').dataset.groupId }]));
        jQuery.fn.tableModelView = function (method) {
            if (!this.length) return this;
            const id = this.closest('.s-g-container').attr('id');
            models[id] ??= createModel(rowsOf(this));
            return method === 'getModel' ? models[id] : this;
        };
        for (const name of ['kanbandrop', 'kanbanafterdrop', 'kanbandroperror', 'kanbandropgrouperror', 'kanbangroupcollapsed'])
            jQuery(document).on(name, (e, d) => events.push({ name, d: { ...d } }));
    });
    for (const path of [file('dom-autoscroller.min.js'), file('dragula.min.js'), script]) await page.addScriptTag({ path });
    await page.evaluate(() => { jQuery(document).trigger('apexreadyend'); });
});

const column = (status, groupId = 'G 1') => page.evaluate(([s, g]) =>
    [...document.querySelectorAll('.reportgroup')].find(e => e.dataset.groupId === g)
        .querySelectorAll(`.kb-item-container[datastatus="${s}"] > .kb-items`).values().map(e => e.dataset.id).toArray(), [status, groupId]);
const eventNames = () => page.evaluate(() => events.map(e => e.name));

async function drag(id, target, where = 0.25) {
    const from = await page.locator(`[data-id="${id}"]`).boundingBox();
    const to = await page.locator(target).first().boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height * where, { steps: 3 });
    await page.mouse.up();
}
const answer = (index, kind, value) =>
    page.evaluate(([i, k, v]) => { calls[i].options[k](v); }, [index, kind, value]);

test('place les cartes dans leur colonne, sur chaque tableau de la page', async () => {
    assert.deepEqual(await column('TODO'), ['a', 'b', 'c', 'd 4]']);
    assert.deepEqual(await column('DONE'), ['x']);
    assert.deepEqual(await column('TODO', 'G3'), ['z']);
    assert.deepEqual(errors, []);
});

test('déplacement accepté', async () => {
    await drag('a', '[data-id="x"]');
    await answer(0, 'success', { success: true });
    assert.deepEqual(await column('DONE'), ['a', 'x']);
    assert.deepEqual(await eventNames(), ['kanbandrop', 'kanbanafterdrop']);
    assert.equal(await page.evaluate(() => calls[0].data.x06), 'DONE');
});

for (const [label, kind, value] of [
    ['refus métier', 'success', { success: false, sqlcode: -20001 }],
    ['échec réseau', 'error', undefined],
    ['réponse vide', 'success', null]
]) {
    test(`${label} : la carte revient à sa place`, async () => {
        await drag('b', '[data-id="x"]');
        assert.deepEqual(await column('TODO'), ['a', 'c', 'd 4]']);
        await answer(0, kind, value);
        assert.deepEqual(await column('TODO'), ['a', 'b', 'c', 'd 4]']);
        assert.deepEqual(await column('DONE'), ['x']);
        assert.deepEqual(await eventNames(), ['kanbandrop', 'kanbandroperror']);
        const stored = await page.evaluate(() => models.b1.rows.b.APEX$ROW_CONTENT);
        assert.match(stored, /data-id="b"/);
        assert.match(stored, /datastatus="TODO"/i);
        assert.deepEqual(errors, []);
    });
}

test('refus après une remontée dans la même colonne', async () => {
    await drag('c', '[data-id="a"]');
    assert.deepEqual(await column('TODO'), ['c', 'a', 'b', 'd 4]']);
    await answer(0, 'success', { success: false });
    assert.deepEqual(await column('TODO'), ['a', 'b', 'c', 'd 4]']);
});

test('deux déplacements en attente : chacun revient à sa propre place', async () => {
    await drag('a', '[data-id="x"]');
    await drag('c', '[data-id="x"]');
    await answer(0, 'error');
    await answer(1, 'error');
    assert.deepEqual(await column('TODO'), ['a', 'b', 'c', 'd 4]']);
});

test('clé contenant des caractères spéciaux', async () => {
    await drag('d 4]', '[data-id="x"]');
    await answer(0, 'error');
    assert.deepEqual(await column('TODO'), ['a', 'b', 'c', 'd 4]']);
    assert.deepEqual(errors, []);
});

test('un clic replie le groupe une seule fois après plusieurs changements de page', async () => {
    await page.evaluate(() => { for (let i = 0; i < 3; i++) jQuery('#b1 .body').trigger('tablemodelviewpagechange'); });
    await page.locator('#b1 .kb-collapse').first().click();
    assert.deepEqual(await eventNames(), ['kanbangroupcollapsed']);
});

test('les écouteurs de défilement automatique ne s’accumulent pas', async () => {
    const net = await page.evaluate(() => {
        let count = 0;
        const add = window.addEventListener, remove = window.removeEventListener;
        window.addEventListener = function (...a) { count++; return add.apply(this, a); };
        window.removeEventListener = function (...a) { count--; return remove.apply(this, a); };
        for (let i = 0; i < 3; i++) jQuery('#b1 .body').trigger('tablemodelviewpagechange');
        return count;
    });
    assert.ok(net <= 0, `${net} écouteurs en trop`);
});

test('refus du déplacement d’un groupe', async () => {
    const order = () => page.evaluate(() => [...document.querySelectorAll('#b1 .reportgroup')].map(e => e.dataset.groupId));
    const from = await page.locator('#b1 .kb-group-card .title').nth(1).boundingBox();
    const to = await page.locator('#b1 .reportgroup').first().boundingBox();
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, to.y + 40, { steps: 5 });
    await page.mouse.move(from.x + 5, to.y + 5, { steps: 5 });
    await page.mouse.up();
    assert.deepEqual(await order(), ['G2', 'G 1']);
    await answer(0, 'error');
    assert.deepEqual(await order(), ['G 1', 'G2']);
});

test('le modèle de carte referme ses balises span', () => {
    const template = sql.slice(sql.indexOf('p_partial_template'), sql.indexOf('p_default_escape_mode'));
    assert.equal(template.match(/<span/g).length, template.match(/<\/span>/g).length);
});

test('tableau vide au départ, rempli par un rafraîchissement', async () => {
    const result = await page.evaluate(() => {
        const body = document.createElement('div');
        body.innerHTML = document.querySelector('#b2').outerHTML.replaceAll('b2', 'b3').replaceAll('G3', 'G9').replaceAll('"z"', '"w"')
            .replaceAll('datastatus="TODO" data-id', 'relocationneed datastatus="DONE" data-id');
        const board = body.firstElementChild, content = board.querySelector('.kb-group-container');
        const holder = content.parentElement;
        content.remove();
        document.body.append(board);
        kanban.initialize('#b3', 'MOVE', null);
        holder.append(content);
        jQuery(holder).trigger('tablemodelviewpagechange');
        return [...board.querySelectorAll('.kb-item-container[datastatus="DONE"] > .kb-items')].map(e => e.dataset.id);
    });
    assert.deepEqual(result, ['w']);
    assert.deepEqual(errors, []);
});

test('le modèle courant est utilisé après son remplacement par la vue', async () => {
    await page.evaluate(() => { window.old = models.b1; models.b1 = createModel(rowsOf(jQuery('#b1'))); });
    await drag('a', '[data-id="x"]');
    assert.match(await page.evaluate(() => models.b1.rows.a.APEX$ROW_CONTENT), /datastatus="DONE"/i);
    assert.equal(await page.evaluate(() => old.rows.a.APEX$ROW_CONTENT), undefined);
});

test('un modèle modifiable garde son état et ses modifications en attente', async () => {
    await page.evaluate(() => {
        models.b1 = createModel(rowsOf(jQuery('#b1')), { editable: true });
        models.b1.setRecordValue('b', 'TITLE', 'modifié');
    });
    await drag('a', '[data-id="x"]');
    assert.deepEqual(await page.evaluate(() => [models.b1.changes(), models.b1.getOption('editable'), models.b1.getOption('trackChanges')]),
        [['b'], true, true]);
});

test('une erreur du modèle n’empêche pas l’enregistrement', async () => {
    await page.evaluate(() => { delete models.b1.rows.a; });
    await drag('a', '[data-id="x"]');
    assert.equal(await page.evaluate(() => calls.length), 1);
    assert.equal(await page.evaluate(() => models.b1.getOption('editable')), false);
    assert.deepEqual(errors, []);
});

test('refus reçu pendant que la même carte est de nouveau glissée', async () => {
    await drag('a', '[data-id="x"]');
    const box = await page.locator('[data-id="a"]').boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 30, { steps: 4 });
    assert.equal(await page.locator('.gu-mirror').count(), 1);
    await answer(0, 'error');
    assert.equal(await page.locator('.kb-item-container .gu-mirror').count(), 0);
    await page.mouse.up();
});

// Colonnes définies en JSON : reconstruit le tableau b1 avec cette définition
const useColumns = json => page.evaluate(source => {
    const old = document.querySelector('#b1');
    const board = old.cloneNode(true);
    board.id = 'b4';
    board.setAttribute('data-columns', source);
    board.querySelectorAll('.kb-items').forEach(c => { c.setAttribute('relocationneed', ''); c.closest('.reportgroup').append(c); });
    window.messages = [];
    for (const level of ['warn', 'error']) apex.debug[level] = m => messages.push(m);
    old.replaceWith(board);
    kanban.initialize('#b4', 'MOVE', null);
    return [...board.querySelectorAll('.reportgroup:first-child .kb-item-container')]
        .map(c => `${c.getAttribute('datastatus')}:${[...c.children].map(e => e.dataset.id)}`);
}, typeof json === 'string' ? json : JSON.stringify(json));
const titles = () => page.evaluate(() => [...document.querySelectorAll('#b4 .kb-col-header')].map(e => e.textContent));

test('colonnes JSON : nombre, ordre et textes suivent la définition', async () => {
    assert.deepEqual(await useColumns([{ id: 'DONE', text: 'Fini' }, { id: 3 }, { ID: 'TODO', TEXT: '<img src=x onerror=xss=1>' }]),
        ['DONE:x', '3:', 'TODO:a,b,c,d 4]']);
    assert.deepEqual(await titles(), ['Fini', '3', '<img src=x onerror=xss=1>']);
    assert.equal(await page.locator('#b4 img').count(), 0);
});

test('colonnes JSON : id manquant ou en double et couleur invalide signalés', async () => {
    assert.deepEqual(await useColumns([{ id: 'TODO', color: 'red;background:url(x)' }, { text: 'x' }, null, { id: 'TODO' }]), ['TODO:a,b,c,d 4]']);
    // couleur, deux id manquants, un doublon, puis la carte sans colonne
    assert.equal(await page.evaluate(() => messages.length), 5);
    assert.equal(await page.locator('#b4 [card-icon-color]').count(), 0);
});

for (const source of ['[{"id":"TODO",}]', '{"id":"TODO"}', '[]', '[{"text":"x"}]', '']) {
    test(`colonnes JSON inutilisables : ${source || '(vide)'}`, async () => {
        assert.deepEqual(await useColumns(source), ['TODO:a,b,c,d 4]', 'DONE:x']);
        assert.equal(await page.locator('#b4 .kb-config-error').count(), 1);
        assert.deepEqual(errors, []);
    });
}

test('colonnes JSON échappées deux fois', async () => {
    assert.deepEqual(await useColumns('[{&quot;id&quot;:&quot;TODO&quot;}]'), ['TODO:a,b,c,d 4]']);
});
