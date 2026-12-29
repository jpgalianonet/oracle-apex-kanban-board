# Kanban Board Component for Oracle APEX

![Preview](https://raw.githubusercontent.com/orblgc/oracle-apex-kanban-board/refs/heads/main/kanbanpreview.png)

This Kanban Board component is inspired by the **Material Kanban Board Plugin**, using it as a UI (HTML-CSS) reference. You can see the inspired plugin [here](https://github.com/McRange/Material-Kanban-Board).

Unlike the original Material Kanban Board Plugin which is implemented as a **Region Type**, this component is built as a **Template Component Type**, providing more flexibility and better integration within APEX.

## Key Features

- **Drag and Drop**: Implemented using the `dragula` JavaScript library.
- **Auto Scroll During Drag**: Enabled by the `dom-auto-scroll` library to improve the user experience during long board drags.
- **High Performance**: Thanks to its lightweight and efficient implementation, the component performs exceptionally well even with many cards.
- **Oracle APEX Integration**:
  - Fully compatible with **Faceted Search**
  - Supports **Pagination**

## Columns in JSON

Set the **Columns (JSON)** attribute. The array order is the display order, and only `id` is required:

```json
[
  {"id":"TO_DO", "text":"To Do", "color":"#3498db", "icon":"fa-clipboard-list"},
  {"id":"DONE", "text":"Done", "color":"#27ae60", "icon":"fa-check-circle"}
]
```

To get the columns from your data, reference an item (`&P1_COLUMNS.`) and fill it with a **Before Header computation**. An item *Source* query is displayed but not saved in session state, so the Ajax process could not read it. Use a CLOB item when the JSON exceeds 4000 bytes. The Ajax process should check the target column on the server:

```sql
select count(*) into l_known
  from json_table(:P1_COLUMNS, '$[*]' columns (id varchar2(100) path '$.id')) j
 where j.id = apex_application.g_x06;
```

A region refresh keeps the columns of the page load. Call `kanban.setColumns('region_static_id', json)` to change them without reloading.

## Development

`template_component_plugin_kanban_board.sql` is the installable export. It embeds the files of `plugin_files/`.

```
npm install
npm run build     # minify script.js and style.css, then embed plugin_files/ in the SQL export
npm run extract   # the reverse, after exporting the plug-in from App Builder
npm test          # browser tests with a simulated APEX (npx playwright install chromium first)
```

Do not edit `*.min.*` or the hexadecimal blocks by hand. The application in `example_app/` still embeds version 1.0.

## Demo

You can try the demo using the link below:

👉 [Click here to view the demo application](https://apex.oracle.com/pls/apex/r/ordibu/demo)

[Buy me a coffee🙂](https://buymeacoffee.com/orblg)

---

Feel free to customize and extend the component based on your needs.
