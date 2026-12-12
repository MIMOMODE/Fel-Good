const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../src');
const scripts=new Map();
for(const file of fs.readdirSync(root,{recursive:true})){
 if(!file.endsWith('.js'))continue;
 const key=path.basename(file,'.js');
 if(scripts.has(key))throw Error('Ambiguous script name: '+key);
 scripts.set(key,path.join(root,file));
}
module.exports=name=>fs.readFileSync(scripts.get(name),'utf8');
