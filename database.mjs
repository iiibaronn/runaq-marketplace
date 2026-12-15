import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createClient } from '@libsql/client/web';
import { cities, demoStores, demoProducts } from './catalog.mjs';

const schema = `
  CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY, role TEXT NOT NULL, phone TEXT NOT NULL, display TEXT NOT NULL, password TEXT NOT NULL, UNIQUE(role,phone));
  CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS stores(slug TEXT PRIMARY KEY, owner INTEGER UNIQUE REFERENCES accounts(id), name TEXT NOT NULL, accent TEXT NOT NULL, story TEXT NOT NULL, logo TEXT NOT NULL, delivery TEXT NOT NULL, featured INTEGER NOT NULL DEFAULT 0, theme TEXT NOT NULL DEFAULT 'natural');
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, store TEXT NOT NULL REFERENCES stores(slug), name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL, image TEXT NOT NULL, sizes TEXT NOT NULL, colors TEXT NOT NULL, description TEXT NOT NULL, hidden INTEGER NOT NULL, published INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, store TEXT NOT NULL REFERENCES stores(slug), product INTEGER NOT NULL REFERENCES products(id), buyer INTEGER REFERENCES accounts(id), item TEXT NOT NULL, name TEXT NOT NULL, city TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, price INTEGER NOT NULL, delivery INTEGER NOT NULL, status INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, checkout TEXT);
  CREATE TABLE IF NOT EXISTS follows(buyer INTEGER REFERENCES accounts(id), merchant TEXT REFERENCES stores(slug), PRIMARY KEY(buyer,merchant));
  CREATE TABLE IF NOT EXISTS resets(account INTEGER PRIMARY KEY REFERENCES accounts(id), digest TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL, last INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
`;

export const demoOnly = process.env.VERCEL === '1' && !process.env.TURSO_DATABASE_URL;

export function openDatabase() {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) {
    if (!process.env.TURSO_AUTH_TOKEN) throw new Error('Missing TURSO_AUTH_TOKEN');
    const client=createClient({url,authToken:process.env.TURSO_AUTH_TOKEN});
    return {
      close:()=>client.close(),
      batch:statements=>client.batch(statements.map(([sql,...args])=>({sql,args})),'write'),
      run:async (sql,...args)=>({changes:(await client.execute({sql,args})).rowsAffected}),
      one:async (sql,...args)=>(await client.execute({sql,args})).rows[0],
      all:async (sql,...args)=>(await client.execute({sql,args})).rows,
    };
  }
  const path=demoOnly?':memory:':resolve(process.env.RUNAQ_DB || 'data/runaq.sqlite');
  if (!demoOnly) mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  return {
    close:()=>db.close(),
    batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results=statements.map(([sql,...args])=>({rowsAffected:db.prepare(sql).run(...args).changes}));
        db.exec('COMMIT');
        return results;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    run:(sql,...args)=>db.prepare(sql).run(...args),
    one:(sql,...args)=>db.prepare(sql).get(...args),
    all:(sql,...args)=>db.prepare(sql).all(...args),
  };
}

export async function initialize(db) {
  await db.batch(schema.split(';').map(sql=>sql.trim()).filter(Boolean).map(sql=>[sql]));
  const migrations=[
    ['stores','theme',"ALTER TABLE stores ADD COLUMN theme TEXT NOT NULL DEFAULT 'natural'"],
    ['orders','checkout','ALTER TABLE orders ADD COLUMN checkout TEXT'],
  ];
  for (const [table,column,sql] of migrations) {
    const hasColumn=async()=> (await db.all('PRAGMA table_info('+table+')')).some(c=>c.name===column);
    if (!await hasColumn()) {
      try { await db.run(sql); }
      catch (error) { if (!await hasColumn()) throw error; }
    }
  }
  await db.run('CREATE UNIQUE INDEX IF NOT EXISTS unique_checkout ON orders(checkout)');
  if (await db.one('SELECT slug FROM stores LIMIT 1')) return;
  const delivery=JSON.stringify(Object.fromEntries(cities.map((city,i)=>[city,i?20000:10000])));
  const shops=demoStores.map(s=>[
    'INSERT OR IGNORE INTO stores(slug,owner,name,accent,story,logo,delivery,featured) VALUES(?,NULL,?,?,?,?,?,?)',
    s.slug,s.name,s.accent,s.story,'',delivery,s.featured,
  ]);
  const products=demoProducts.map(([name,img,category,price,store],i)=>[
    'INSERT OR IGNORE INTO products VALUES(?,?,?,?,?,?,?,?,?,0,1)',
    i+1,store,name,category,price*1000,'/media/'+img+'.jpg',category==='fashion'?'["S","M","L"]':'[]','[]','',
  ]);
  await db.batch([...shops,...products]);
}
