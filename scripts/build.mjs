import {readFile,writeFile,mkdir,copyFile} from "node:fs/promises";
import {build} from "esbuild";
import {exhibitionServer,exhibitionPages} from "../src/urls.js";

const pages = process.argv.includes("--pages");
const client = pages ? "dist/pages" : "dist/client";
const publicUrl = pages ? exhibitionPages : exhibitionServer;
const files = [
  ["style.css","public/style.css","text/css; charset=utf-8"],
  ["unloop-logo.png","public/unloop-logo.png","image/png"],
  ["favicon.png","public/favicon.png","image/png"],
  ["unloop-og.jpg","public/unloop-og.jpg","image/jpeg"],
  ["pretendard.woff2","node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2","font/woff2"],
  ["pretendard-license.txt","node_modules/pretendard/dist/LICENSE.txt","text/plain; charset=utf-8"]
];

await mkdir(client,{recursive:true});
const html = (await readFile("public/index.html","utf8"))
  .replaceAll("__UNLOOP_PUBLIC_URL__",publicUrl)
  .replace("__UNLOOP_API_ORIGIN__",pages ? new URL(exhibitionServer).origin : "")
  .replace("__UNLOOP_ENTRY_URL__",pages ? exhibitionPages : "");
await Promise.all([
  build({entryPoints:["src/app.js"],bundle:true,format:"esm",target:"es2022",minify:true,legalComments:"inline",outfile:client+"/app.js"}),
  writeFile(client+"/index.html",html),
  ...files.map(([name,source]) => copyFile(source,client+"/"+name))
]);

if (pages) {
  await writeFile(client+"/.nojekyll","");
} else {
  await Promise.all(["dist/server","dist/.openai"].map(path => mkdir(path,{recursive:true})));
  await copyFile(".openai/hosting.json","dist/.openai/hosting.json");
  const assets = Object.fromEntries(await Promise.all([
    ["app.js",null,"text/javascript; charset=utf-8"],...files
  ].map(async ([file,_source,type]) => {
    const binary = !type.startsWith("text/");
    const body = await readFile(client+"/"+file,binary ? "base64" : "utf8");
    return ["/"+file,[type,body,binary]];
  })));
  assets["/"] = ["text/html; charset=utf-8",html,false];
  await writeFile("dist/server/assets.js","export default "+JSON.stringify(assets)+";\n");
  await build({entryPoints:["src/worker.js"],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:"dist/server/index.js",legalComments:"inline"});
}
