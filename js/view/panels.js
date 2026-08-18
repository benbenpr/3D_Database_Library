// Info-panel rendering: column list, relations, indexes, triggers, the Data
// tab, and the shared SQL result-table builder.

// Maps a raw SQL type to a short plain-language description, e.g. "VARCHAR(100)" -> "Text".
// `detail` adds a size/precision note when the raw type carries one worth surfacing.
function describeColumnType(sqlType) {
    const raw = (sqlType || '').trim();
    const match = raw.match(/^([A-Za-z0-9_ ]+?)\s*(\(([^)]*)\))?$/);
    const base = (match ? match[1] : raw).trim().toUpperCase();
    const arg = match ? match[3] : null;

    const FRIENDLY_NAMES = {
        INT: 'Whole number', INTEGER: 'Whole number', BIGINT: 'Whole number',
        SMALLINT: 'Whole number', TINYINT: 'Whole number', MEDIUMINT: 'Whole number',
        DECIMAL: 'Decimal number', NUMERIC: 'Decimal number', FLOAT: 'Decimal number',
        DOUBLE: 'Decimal number', REAL: 'Decimal number',
        VARCHAR: 'Text', CHAR: 'Text', TEXT: 'Text', LONGTEXT: 'Text',
        MEDIUMTEXT: 'Text', TINYTEXT: 'Text', STRING: 'Text', NVARCHAR: 'Text', NCHAR: 'Text',
        DATE: 'Date', DATETIME: 'Date & time', TIMESTAMP: 'Date & time', TIME: 'Time',
        BOOLEAN: 'Yes / No', BOOL: 'Yes / No',
        BLOB: 'Binary data', BINARY: 'Binary data', VARBINARY: 'Binary data',
        JSON: 'Structured data', ENUM: 'One of a fixed list', UUID: 'Unique ID'
    };
    const friendly = FRIENDLY_NAMES[base] || 'Custom data';

    let detail = '';
    if (['VARCHAR', 'CHAR', 'NVARCHAR', 'NCHAR'].includes(base) && arg) {
        detail = `up to ${arg} characters`;
    } else if (['DECIMAL', 'NUMERIC'].includes(base) && arg) {
        detail = `precision ${arg}`;
    }

    return { friendly, detail, raw };
}

function createColBadge(text, className, title) {
    const span = document.createElement('span');
    span.className = `col-badge ${className}`;
    span.textContent = text;
    if (title) span.title = title;
    return span;
}

// Shared badge set for a column's notable properties, reused by both the side panel's
// column list and the open-book detail overlay so the wording stays consistent.
function buildColumnBadges(col) {
    const frag = document.createDocumentFragment();
    if (col.is_pk) frag.appendChild(createColBadge('Primary Key', 'badge-pk', 'Uniquely identifies each row'));
    if (col.is_auto_increment) frag.appendChild(createColBadge('Auto-Increment', 'badge-ai', 'Filled in automatically for new rows'));
    if (col.is_unique) frag.appendChild(createColBadge('Unique', 'badge-uq', 'No two rows can share this value'));
    if (col.is_nullable === false && !col.is_pk) frag.appendChild(createColBadge('Required', 'badge-nn', 'Cannot be left empty'));
    return frag;
}

function sqlIdent(name) {
    return `"${String(name).replace(/"/g, '""')}"`;
}

function sqlStringLiteral(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

function renderPanelIndexes(tableName) {
    const container = document.getElementById('panel-indexes');
    container.innerHTML = '';
    if (!sqlDb) return;

    const result = querySqlDb(
        `SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=${sqlStringLiteral(tableName)} AND name NOT LIKE 'sqlite_autoindex_%'`
    );
    if (!result || result.rows.length === 0) return;

    const heading = document.createElement('h4');
    heading.textContent = 'Indexes';
    container.appendChild(heading);

    result.rows.forEach(([name]) => {
        const row = document.createElement('div');
        row.className = 'index-row';
        const icon = document.createElement('img');
        icon.className = 'svg-icon';
        icon.src = '/objects/icons_svg/flash-on-svgrepo-com.svg';
        icon.alt = '';
        row.appendChild(icon);
        const nameSpan = document.createElement('span');
        nameSpan.className = 'index-name';
        nameSpan.textContent = name;
        row.appendChild(nameSpan);
        row.appendChild(document.createTextNode(' — speeds up lookups on this table'));
        container.appendChild(row);
    });
}

// Triggers defined on this table (if the uploaded .sql had CREATE TRIGGER
// statements) — mirrors renderPanelIndexes. Triggers are already live in the
// in-browser database regardless of whether they're listed here (they fire
// normally for INSERT/UPDATE/DELETE run through the SQL Console); this just
// makes them visible so it's not a total black box.
function renderPanelTriggers(tableName) {
    const container = document.getElementById('panel-triggers');
    container.innerHTML = '';
    if (!sqlDb) return;

    const result = querySqlDb(
        `SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name=${sqlStringLiteral(tableName)}`
    );
    if (!result || result.rows.length === 0) return;

    const heading = document.createElement('h4');
    heading.textContent = 'Triggers';
    container.appendChild(heading);

    result.rows.forEach(([name]) => {
        const row = document.createElement('div');
        row.className = 'index-row';
        const icon = document.createElement('img');
        icon.className = 'svg-icon';
        icon.src = '/objects/icons_svg/flash-on-svgrepo-com.svg';
        icon.alt = '';
        row.appendChild(icon);
        const nameSpan = document.createElement('span');
        nameSpan.className = 'index-name';
        nameSpan.textContent = name;
        row.appendChild(nameSpan);
        row.appendChild(document.createTextNode(' — fires automatically on INSERT/UPDATE/DELETE'));
        container.appendChild(row);
    });
}

function renderSqlResultTable(container, columns, rows) {
    const table = document.createElement('table');
    table.className = 'sample-data-table';
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    columns.forEach(col => {
        const th = document.createElement('th');
        th.textContent = col;
        headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach(row => {
        const tr = document.createElement('tr');
        row.forEach(val => {
            const td = document.createElement('td');
            td.textContent = val === null ? 'NULL' : val;
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    container.appendChild(table);
}

// The info panel's "Data" tab: total row count plus up to DATA_TAB_ROW_LIMIT
// actual rows, rendered lazily (only when that tab is opened).
const DATA_TAB_ROW_LIMIT = 100;

function renderPanelDataTab(tableName) {
    const summaryEl = document.getElementById('panel-data-summary');
    const tableEl = document.getElementById('panel-data-table');
    summaryEl.innerHTML = '';
    tableEl.innerHTML = '';

    if (!sqlDb) {
        summaryEl.textContent = 'No live database yet.';
        return;
    }

    const countResult = querySqlDb(`SELECT COUNT(*) FROM ${sqlIdent(tableName)}`);
    const totalCount = countResult && countResult.rows.length ? countResult.rows[0][0] : 0;

    if (totalCount === 0) {
        summaryEl.textContent = 'This table has no rows — no INSERT statements for it in the uploaded file.';
        return;
    }

    summaryEl.textContent = totalCount > DATA_TAB_ROW_LIMIT
        ? `${totalCount.toLocaleString()} rows total — showing the first ${DATA_TAB_ROW_LIMIT}`
        : `${totalCount.toLocaleString()} row${totalCount === 1 ? '' : 's'} total`;

    const result = querySqlDb(`SELECT * FROM ${sqlIdent(tableName)} LIMIT ${DATA_TAB_ROW_LIMIT}`);
    if (result && result.rows.length > 0) {
        renderSqlResultTable(tableEl, result.columns, result.rows);
    }
}

function renderBookDetailExamples(tableName, columnName) {
    const el = document.getElementById('book-detail-examples');
    if (!sqlDb) { el.style.display = 'none'; return; }

    const result = querySqlDb(
        `SELECT DISTINCT ${sqlIdent(columnName)} FROM ${sqlIdent(tableName)} WHERE ${sqlIdent(columnName)} IS NOT NULL LIMIT 5`
    );
    if (!result || result.rows.length === 0) { el.style.display = 'none'; return; }

    el.innerHTML = '';
    const label = document.createElement('span');
    label.className = 'examples-label';
    label.textContent = 'Example values:';
    el.appendChild(label);
    result.rows.forEach(([val]) => {
        const span = document.createElement('span');
        span.className = 'example-value';
        span.textContent = String(val);
        el.appendChild(span);
    });
    el.style.display = 'block';
}

// Builds one relation row: descriptive text plus a dedicated "Highlight"
// button (rather than making the whole sentence clickable) that highlights
// the connected shelf.
function createRelationRow(text, targetTable, extraClass = '') {
    const row = document.createElement('div');
    row.className = `relation-row ${extraClass}`.trim();

    const label = document.createElement('span');
    label.className = 'relation-row-text';
    label.textContent = text;
    row.appendChild(label);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relation-highlight-btn';
    btn.title = `Highlight the "${targetTable}" shelf`;
    const icon = document.createElement('img');
    icon.src = '/objects/icons_svg/target-svgrepo-com.svg';
    icon.alt = '';
    btn.appendChild(icon);
    btn.appendChild(document.createTextNode('Highlight'));
    btn.addEventListener('click', () => highlightShelf(targetTable));
    row.appendChild(btn);

    return row;
}

// Builds the relation list for a table's info panel. Shows a plain message
// when there are none.
function renderRelationRows(container, outgoing, incoming) {
    container.innerHTML = '';

    // No heading: this renders inside the panel's own Relations tab, whose button
    // already names it. A second "Relations" title directly under it read as a
    // duplicate.
    if (outgoing.length === 0 && incoming.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'relation-row relation-empty';
        empty.textContent = 'This table has no foreign keys.';
        container.appendChild(empty);
        return;
    }

    outgoing.forEach(rel => {
        container.appendChild(createRelationRow(
            `Connects to "${rel.target_table}" through its ${rel.foreign_key} column`,
            rel.target_table
        ));
    });
    incoming.forEach(rel => {
        container.appendChild(createRelationRow(
            `"${rel.from_table}" points here through its ${rel.foreign_key} column`,
            rel.from_table,
            'relation-incoming'
        ));
    });
}
