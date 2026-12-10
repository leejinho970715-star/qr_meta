import {readFile,writeFile,mkdir,copyFile} from "node:fs/promises";
import {build} from "esbuild";

await Promise.all(["dist/client","dist/server","dist/.openai"].map(path => mkdir(path,{recursive:true})));
await Promise.all([
  build({entryPoints:["src/app.js"],bundle:true,format:"esm",target:"es2022",minify:true,legalComments:"inline",outfile:"dist/client/app.js"}),
  copyFile("public/index.html","dist/client/index.html"),
  copyFile("public/style.css","dist/client/style.css"),
  copyFile(".openai/hosting.json","dist/.openai/hosting.json")
]);
const assets = Object.fromEntries(await Promise.all([
  ["/","index.html","text/html; charset=utf-8"],
  ["/app.js","app.js","text/javascript; charset=utf-8"],
  ["/style.css","style.css","text/css; charset=utf-8"]
].map(async ([route,file,type]) => [route,[type,await readFile("dist/client/"+file,"utf8")]])));
await writeFile("dist/server/assets.js","export default "+JSON.stringify(assets)+";\n");
await build({entryPoints:["src/worker.js"],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:"dist/server/index.js",legalComments:"inline"});
