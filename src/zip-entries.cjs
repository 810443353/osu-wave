// With decodeStrings:false we can skip a bad path without aborting iteration.
async function* safeEntries(zip){
  const {getFileNameLowLevel,validateFileName}=require('yauzl')
  for await(const e of zip.eachEntry()){
    const name=getFileNameLowLevel(e.generalPurposeBitFlag,e.fileNameRaw,e.extraFields,false)
    if(validateFileName(name)||name.includes('\0'))continue
    e.fileName=name
    yield e
  }
}
module.exports={safeEntries}
