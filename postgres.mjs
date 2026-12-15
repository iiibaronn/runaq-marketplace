import pg from 'pg';
import { supabaseCA } from './supabase-ca.mjs';

const { Pool, types } = pg;
const qualify = sql => sql.replace(/@([a-z_]+)/g,'runaq.$1');
function postgresSql(sql) {
  let index=0;
  return qualify(sql).replace(/\?/g,()=>'$'+(++index));
}

function queries(client) {
  const query=(sql,args)=>client.query(postgresSql(sql),args);
  return {
    one:async (sql,...args)=>(await query(sql,args)).rows[0],
    all:async (sql,...args)=>(await query(sql,args)).rows,
    run:async (sql,...args)=>({changes:(await query(sql,args)).rowCount}),
    async batch(statements) {
      const results=[];
      for (const [sql,...args] of statements) results.push({rowsAffected:(await query(sql,args)).rowCount});
      return results;
    },
  };
}

export function openPostgres(connectionString) {
  let url;
  try {
    url=new URL(connectionString);
    if (!['postgres:','postgresql:'].includes(url.protocol)) throw new Error('Invalid PostgreSQL protocol');
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
  } catch {
    const error=new Error('Invalid DATABASE_URL');
    error.code='RUNAQ_DB_URL';
    throw error;
  }
  const local=process.env.VERCEL!=='1' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  for (const key of ['ssl','sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat']) url.searchParams.delete(key);
  const supabaseHost=/^[a-z0-9-]+\.pooler\.supabase\.com$|^db\.[a-z0-9]+\.supabase\.co$/i.test(url.hostname);
  const tls=supabaseHost?{ca:supabaseCA,rejectUnauthorized:true}:{rejectUnauthorized:true};
  const pool=new Pool({
    connectionString:url.href,
    ssl:local?false:tls,
    max:2,
    connectionTimeoutMillis:6000,
    idleTimeoutMillis:10000,
    allowExitOnIdle:true,
    types:{
      getTypeParser(oid,format) {
        return oid===20 && format!=='binary'?Number:types.getTypeParser(oid,format);
      },
    },
  });
  pool.on('error',error=>console.error('RUNAQ database idle connection',error.code ?? error.name));

  async function transaction(work,isolation='') {
    const client=await pool.connect();
    try {
      await client.query('BEGIN'+isolation);
      const result=await work(queries(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    ...queries(pool),
    close:()=>pool.end(),
    async batch(statements) {
      for (let attempt=0;;attempt++) {
        try {
          return await transaction(db=>db.batch(statements),' ISOLATION LEVEL SERIALIZABLE');
        } catch (error) {
          if (attempt>=2 || !['40001','40P01'].includes(error.code)) throw error;
        }
      }
    },
    setup:initialize=>transaction(async db=>{
      await db.one('SELECT pg_advisory_xact_lock(1700945865,3101)');
      await db.run('CREATE SCHEMA IF NOT EXISTS runaq');
      await initialize(db,true);
    }),
  };
}
