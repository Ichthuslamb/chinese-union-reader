const assert=require('node:assert/strict'),Module=require('node:module')
const load=Module._load
Module._load=function(k,...args){return k==='obsidian'?new Proxy({},{get:()=>class{}}):load.call(this,k,...args)}
const fs=require('node:fs')
assert.ok(fs.statSync('dist/main.js').size<5000000)
assert.deepEqual(fs.readFileSync('main.js'),fs.readFileSync('dist/main.js'))
assert.equal(require('./manifest.json').version,require('./package.json').version)
assert.doesNotMatch(fs.readFileSync('styles.css','utf8'),/!important|:has\(|text-indent:|text-justify:|box-decoration-break:|text-decoration:/)
const Plugin=require('./dist/main.js')
async function check(){
 const p=new Plugin()
 p.loadData=async()=>null
 const lib=await p.library()
 assert.equal(lib.rows.length,31103)
 let joinedCount=0
 for(let i=0;i<lib.rows.length;i++){
  const expanded=lib.expand([i])
  if(expanded.length>1){joinedCount++;assert.equal(lib.parse(lib.label(i))[0],expanded[0])}
 }
 assert.equal(joinedCount,141)
 let total=0,chapters=0,links=[0,0]
 for(let b=1;b<=66;b++){
  const book=await lib.book(b)
  for(let c=1;c<=book.length;c++){
   chapters++
   const groups=await lib.crossChapter(b,c,3)
   const secondary=await lib.crossChapter(b,c,2)
   for(const [key,items] of Object.entries(groups)){
    assert.deepEqual(secondary[key]||[],items.filter(g=>g[2]===2))
   }
   for(const [key,items] of Object.entries(groups))for(const [,ids,mask] of items){
    assert.equal(new Set(ids).size,ids.length)
    assert.ok(ids.every(i=>lib.rows[i]&&i!==Number(key)))
    links[mask-1]+=ids.length
   }
   for(const [txt,,,cuts,marks] of book[c-1]){
    if(!txt)continue
    total++
    assert.ok(!txt.includes('\\')&&!txt.includes('�'))
    assert.ok(cuts.every(([i])=>i>0&&i<txt.length))
    assert.ok(marks.every(([a,z])=>a<z&&a>=0&&z<=txt.length))
   }
  }
 }
 assert.equal(total,31032)
 assert.equal(chapters,1189)
 assert.deepEqual(links,[636145,603207])
 assert.equal(await lib.format([0]),'创世记 1:1 起初，上帝创造天地。')
 const combined=lib.parse('创24:30')
 assert.equal(combined.length,1)
 assert.match(await lib.format(combined),/^创世记 24:29–30 /)
 assert.match(await lib.format(lib.parse('太18:11')),/有古卷加/)
 let hits
 await lib.search('上帝','全书',0,()=>true,ids=>hits=ids)
 assert.ok(hits.length>3000)
 assert.ok(hits.includes(0))
 assert.match(lib.syncFormat(lib.parse('林后7:2,4')),/^哥林多后书 7:2, 4 /)
 p.loadData=async()=>({verses:{'创世记 1:1':'本地测试'},refs:{'创世记 1:1':['约翰福音 1:1']}})
 const local=await p.makeLibrary()
 assert.equal(await local.verse(0),'本地测试')
 assert.equal((await local.crossChapter(1,1,4))[0][0][1][0],lib.id(43,1,1))
 console.log({total,chapters,links,hits:hits.length})
}
check().catch(e=>{console.error(e);process.exitCode=1})
