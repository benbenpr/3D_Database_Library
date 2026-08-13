// Live SQLite database (built from the uploaded schema's transpiled SQL).
// Powers sample data previews, the indexes/views listing, and the practice SQL console.

let sqlDb = null;
let sqlJsPromise = null;

function getSqlJs() {
    if (!sqlJsPromise) {
        sqlJsPromise = initSqlJs({
            locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`
        });
    }
    return sqlJsPromise;
}

async function buildSqlDatabase(sqliteStatements) {
    sqlDb = null;
    if (!sqliteStatements || sqliteStatements.length === 0) return;

    try {
        const SQL = await getSqlJs();
        const db = new SQL.Database();
        sqliteStatements.forEach(stmt => {
            try {
                db.run(stmt);
            } catch (e) {
                console.warn('Skipped a statement while building the live database:', stmt, e.message);
            }
        });
        sqlDb = db;
    } catch (e) {
        console.error('Could not start the in-browser SQL engine:', e);
        sqlDb = null;
    }
}

// Runs a read query against the live database, returning a simple { columns, rows } shape
// (or null if there's no live database yet, e.g. it's still loading).
function querySqlDb(sql) {
    if (!sqlDb) return null;
    const result = sqlDb.exec(sql);
    if (result.length === 0) return { columns: [], rows: [] };
    return { columns: result[0].columns, rows: result[0].values };
}
