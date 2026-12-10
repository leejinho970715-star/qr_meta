import {createServer} from "node:http";
import {mkdirSync,readFileSync} from "node:fs";
import {Readable} from "node:stream";
import {DatabaseSync} from "node:sqlite";
import {dirname} from "node:path";
import worker from "./dist/server/index.js";
import {maintain} from "./src/api.js";

function openDatabase(filename) {
  if (filename !== ":memory:") mkdirSync(dirname(filename),{recursive:true});
  const database = new DatabaseSync(filename);
  database.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  database.exec(readFileSync(new URL("./drizzle/0000_visits.sql",import.meta.url),"utf8"));
  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      return {bind:(...params) => ({
        all:() => ({results:statement.all(...params)}),
        run:() => statement.run(...params)
      })};
    },
    batch(statements) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const result = statements.map(statement => statement.run());
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

const upstream = process.env.CAMP_UPSTREAM ? new URL(process.env.CAMP_UPSTREAM) : null;
if (upstream && (upstream.protocol !== "https:" || upstream.username || upstream.password)) {
  throw new Error("CAMP_UPSTREAM must be an HTTPS URL without credentials.");
}
const env = {...process.env,DB:upstream ? null : openDatabase(process.env.DB_FILE || ".camp-data/visits.sqlite")};
const configured = env.PUBLIC_URL ? new URL(env.PUBLIC_URL) : null;
const port = Number(env.PORT || 3000);
const host = env.HOST || "127.0.0.1";
const background = promise => { promise.catch(error => console.error(error.message)); };
const sharedRoutes = new Set(["/api/state","/api/join","/api/pulse","/api/leave"]);

async function forward(request) {
  const {origin,pathname} = new URL(request.url);
  if (!sharedRoutes.has(pathname)) return new Response(null,{status:404});
  if (request.headers.has("origin") && request.headers.get("origin") !== origin) {
    return new Response(null,{status:403});
  }
  const contentType = request.headers.get("content-type");
  try {
    const response = await fetch(new URL(pathname,upstream),{
      method:request.method,
      headers:contentType ? {"Content-Type":contentType} : {},
      ...(request.body ? {body:request.body,duplex:"half"} : {}),
      redirect:"error",
      signal:AbortSignal.timeout(7000)
    });
    return new Response(response.body,{status:response.status,headers:{
      "Content-Type":response.headers.get("content-type") || "text/plain",
      "Cache-Control":"no-store"
    }});
  } catch {
    return Response.json({message:"공개 전시에 연결할 수 없어요."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}

const server = createServer(async (incoming,outgoing) => {
  try {
    const requestHost = incoming.headers.host || "localhost:"+port;
    const protocol = configured?.host === requestHost ? configured.protocol : "http:";
    if (!incoming.url?.startsWith("/") || incoming.url.startsWith("//")) {
      outgoing.writeHead(400).end();
      return;
    }
    const url = protocol+"//"+requestHost+incoming.url;
    const request = new Request(url,{
      method:incoming.method,headers:incoming.headers,
      ...(!["GET","HEAD"].includes(incoming.method) ? {body:Readable.toWeb(incoming),duplex:"half"} : {})
    });
    const response = upstream && new URL(url).pathname.startsWith("/api/")
      ? await forward(request)
      : await worker.fetch(request,env,{waitUntil:background});
    outgoing.writeHead(response.status,Object.fromEntries(response.headers.entries()));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error.message);
    if (!outgoing.headersSent) outgoing.writeHead(500,{"Content-Type":"application/json"});
    outgoing.end(JSON.stringify({message:"전시 서버에서 오류가 발생했어요."}));
  }
});
if (!upstream) {
  background(maintain(env));
  setInterval(() => background(maintain(env)),10000).unref();
}
server.listen(port,host,() => console.log("UNLOOP ready at http://"+host+":"+server.address().port));
