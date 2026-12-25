const fs=require('node:fs/promises')
const path=require('node:path')
const {pipeline}=require('node:stream/promises')
const {createWriteStream}=require('node:fs')
const {importSetDetailed,limit}=require('./map-import.cjs')

const modes=['osu','taiko','fruits','mania']
const statuses=['graveyard','wip','pending','ranked','approved','qualified','loved']
const sorts=['play_count:desc','favourite_count:desc','ranked_date:desc','submitted_date:desc','bpm:desc','bpm:asc']
const headers={'User-Agent':'osu!wave/2.22'}
const failure=code=>Object.assign(Error(code),{code})
const validId=id=>Number.isSafeInteger(id)&&id>0
const str=value=>typeof value==='string'?value:''
function parseSetId(input){
  const match=String(input).trim().match(/^(?:#?(\d+)|(?:https?:\/\/)?osu\.ppy\.sh\/(?:beatmapsets|s)\/(\d+)\/?(?:[?#].*)?)$/i)
  const id=Number(match?.[1]||match?.[2])
  return validId(id)?id:null
}
function numeric(value,min=0,max=Number.MAX_SAFE_INTEGER,integer=false){
  if(!['number','string'].includes(typeof value)||!/^-?\d+(?:\.\d+)?$/.test(String(value)))return
  const n=Number(value)
  if(n>=min&&n<=max&&(!integer||Number.isInteger(n))&&!String(n).includes('e'))return n
}
const integer=(v,min,max)=>numeric(v,min,max,true)
function filters(p){
  return {
    mode:integer(p.mode,0,3),status:integer(p.status,-2,4),
    genre:integer(p.genre,1,14),language:integer(p.language,1,14),
    bpmFrom:numeric(p.bpmFrom),bpmTo:numeric(p.bpmTo),
    starsFrom:numeric(p.starsFrom),starsTo:numeric(p.starsTo)
  }
}
function buildOsuDirectQuery(p={}){
  const f=filters(p),conditions=[]
  for(const [key,expr] of Object.entries({
    genre:'genre_id =',language:'language_id =',bpmFrom:'bpm >=',bpmTo:'bpm <=',
    starsFrom:'beatmaps.difficulty_rating >=',starsTo:'beatmaps.difficulty_rating <='
  }))if(f[key]!=null)conditions.push(expr+' '+f[key])
  const text=str(p.query).replace(/[\[\]\x00-\x1f]/g,' ').trim()
  return (conditions.length?'['+conditions.join(' AND ')+'] ':'').concat(text).trim()
}
function media(value,host,id){
  try{
    const url=new URL(str(value).replace(/^\/\//,'https://'))
    if(url.origin!=='https://'+host||url.username||url.password)return ''
    if(id&&url.pathname!=='/preview/'+id+'.mp3')return ''
    return url.href
  }catch{return ''}
}
function normalizeSet(raw){
  const setId=integer(raw?.id,1)
  if(!setId)return null
  const image=v=>media(v,'assets.ppy.sh')
  const covers=raw.covers||{}
  const cover=image(covers.card)||image(covers.list)||image(covers.cover)
  const previewUrl=media(raw.preview_url,'b.ppy.sh',setId)
  const diffs=(Array.isArray(raw.beatmaps)?raw.beatmaps:[]).filter(Boolean).map(d=>({
    id:integer(d.id,1),version:str(d.version),mode:integer(d.mode_int,0,3)??modes.indexOf(d.mode),
    stars:numeric(d.difficulty_rating),length:numeric(d.total_length)||0
  }))
  const stars=diffs.map(d=>d.stars).filter(Number.isFinite)
  const ranked=integer(raw.ranked,-2,4)??(statuses.indexOf(raw.status)-2)
  return {
    setId,title:str(raw.title),titleUnicode:str(raw.title_unicode),artist:str(raw.artist),
    artistUnicode:str(raw.artist_unicode),creator:str(raw.creator),status:statuses[ranked+2]||'',ranked,
    bpm:numeric(raw.bpm)||0,favouriteCount:numeric(raw.favourite_count)||0,playCount:numeric(raw.play_count)||0,
    video:!!raw.video,storyboard:!!raw.storyboard,previewUrl,cover,coverList:image(covers.list)||cover,
    modes:[...new Set(diffs.map(d=>d.mode).filter(m=>m>=0))],
    length:diffs.reduce((n,d)=>Math.max(n,d.length),0),
    starsMin:stars.length?Math.min(...stars):0,starsMax:stars.length?Math.max(...stars):0,
    diffCount:diffs.length,diffs,hasAudioPreview:!!previewUrl,downloadDisabled:!!raw.availability?.download_disabled
  }
}
function matchesFilters(raw,p){
  const f=filters(p),s=raw.setId?raw:normalizeSet(raw)
  if(!s||f.status!=null&&s.ranked!==f.status)return false
  for(const key of ['genre','language']){
    if(f[key]!=null&&Number(raw[key+'_id']??raw[key]?.id)!==f[key])return false
  }
  if(s.bpm<f.bpmFrom||s.bpm>f.bpmTo)return false
  if(f.mode==null&&f.starsFrom==null&&f.starsTo==null)return true
  return s.diffs.some(d=>(f.mode==null||d.mode===f.mode)&&
    (f.starsFrom==null||d.stars>=f.starsFrom)&&(f.starsTo==null||d.stars<=f.starsTo))
}
function httpError(status){
  return failure(status===429?'rate_limit':status>=500?'unavailable':'request')
}
function createService({mapRoot,hasSet=()=>false,refresh=()=>{},request=fetch,saveDialog,openDialog,tempDir=require('node:os').tmpdir()}={}){
  const jobs=new Map()
  async function json(url){
    const signal=AbortSignal.timeout(12000)
    try{
      const response=await request(String(url),{headers,signal,redirect:'error'})
      if(!response.ok)throw httpError(response.status)
      return await response.json()
    }catch(e){
      if(signal.aborted||['AbortError','TimeoutError'].includes(e.name))throw failure('timeout')
      if(['rate_limit','unavailable','request'].includes(e.code))throw e
      throw failure('network')
    }
  }
  async function search(p={}){
    const amount=integer(p.amount,1,101)??24,offset=integer(p.offset,0)??0
    const sort=sorts.includes(p.sort)?p.sort:sorts[0]
    const id=parseSetId(p.query),f=filters(p)
    const result=(items,mirrorUsed,hasMore)=>({items,mirrorUsed,offset,amount,hasMore,fallback:mirrorUsed==='catboy'&&p.mirror!=='catboy'})
    if(id){
      try{
        const item=normalizeSet(await json('https://osu.direct/api/v2/s/'+id))
        if(item?.setId===id)return result([item],'osudirect',false)
      }catch{}
    }
    for(const mirror of p.mirror==='catboy'?['catboy']:['osudirect','catboy']){
      const backup=mirror==='catboy'
      const url=new URL('https://'+(backup?'catboy.best':'osu.direct')+'/api/v2/search')
      url.search=new URLSearchParams(backup?{query:id||str(p.query).trim(),limit:amount,offset}:
        {q:id||buildOsuDirectQuery(p),amount,offset,sort})
      for(const key of ['mode','status'])if(!id&&f[key]!=null)url.searchParams.set(key,f[key])
      try{
        const data=await json(url),rows=data?.beatmapsets??data?.hits??data
        if(!Array.isArray(rows))throw failure('unavailable')
        let page=rows.filter(r=>r&&(!id||Number(r.id)===id))
        if(backup&&!id){
          const [field,order]=sort.split(':')
          const value=r=>field.endsWith('_date')?Date.parse(r[field])||0:Number(r[field])||0
          page=page.filter(r=>matchesFilters(r,p)).sort((a,b)=>(value(a)-value(b))*(order==='asc'?1:-1))
        }
        return result(page.map(normalizeSet).filter(Boolean).slice(0,amount),mirror,!id&&rows.length>=amount)
      }catch(e){
        if(backup||e.code==='request')throw e
      }
    }
  }
  function cancel(id){
    if(id!=null&&!validId(id))return false
    let cancelled=false
    for(const [key,job] of jobs)if(id==null||id===key){
      job.abort()
      cancelled=true
    }
    return cancelled
  }
  async function downloadAndImport(setId,options={},onProgress=()=>{}){
    if(!validId(setId))throw failure('invalid_id')
    if(jobs.has(setId))throw failure('busy')
    const noVideo=options.noVideo!==false,suffix=noVideo?'n':''
    const urls={
      osudirect:'https://osu.direct/api/d/'+setId+(noVideo?'?noVideo=1':''),
      hinamizawa:'https://mirror.hinamizawa.ai/api/v1/hinai/d/'+setId+suffix,
      nerinyan:'https://api.nerinyan.moe/d/'+setId+(noVideo?'?nv=1':''),
      catboy:'https://catboy.best/d/'+setId+suffix
    }
    const hosts=new Set([...Object.values(urls).map(u=>new URL(u).host),'storage.osu.direct','dl.nerinyan.moe'])
    const order=Array.isArray(options.mirrorOrder)?options.mirrorOrder:
      [options.mirror==='catboy'?'catboy':'osudirect',...Object.keys(urls)]
    const controller=new AbortController()
    jobs.set(setId,controller)
    let stage,mirror,bytes=0,total=0
    const emit=(phase,extra)=>onProgress({phase,setId,bytes,total,mirror,...extra})
    async function download(file,signal){
      let url=urls[mirror],response
      for(let hop=0;;hop++){
        response=await request(url,{headers,signal,redirect:'manual'})
        if(response.ok)break
        await response.body?.cancel()
        if(![301,302,303,307,308].includes(response.status))throw httpError(response.status)
        const location=response.headers.get('location')
        if(!location||hop>=5)throw failure('redirect')
        const next=new URL(location,url)
        if(next.protocol!=='https:'||next.username||next.password||!hosts.has(next.host))throw failure('redirect')
        url=next.href
      }
      total=Number(response.headers.get('content-length'))||0
      if(total>limit){
        await response.body?.cancel()
        throw failure('size')
      }
      let last=Date.now(),signature=Buffer.alloc(0)
      await pipeline(response.body,async function*(chunks){
        for await(const chunk of chunks){
          bytes+=chunk.byteLength
          if(bytes>limit)throw failure('size')
          if(signature.length<4)signature=Buffer.concat([signature,chunk.subarray(0,4-signature.length)])
          if(Date.now()-last>=200){
            last=Date.now()
            emit('downloading')
          }
          yield chunk
        }
      },createWriteStream(file,{flags:'w'}),{signal})
      if(signature.toString('hex')!=='504b0304'||total&&total!==bytes)throw failure('map')
    }
    try{
      let dest
      if(options.saveOnly){
        const choice=options.savePath||await saveDialog(setId)
        dest=typeof choice==='string'?choice:choice?.filePath
        if(!dest||choice?.canceled)throw failure('cancelled')
        if(!path.isAbsolute(dest)||path.extname(dest).toLowerCase()!=='.osz')throw failure('path')
      }
      stage=await fs.mkdtemp(path.join(dest?path.dirname(dest):tempDir,'.wave-osz-'))
      const file=path.join(stage,setId+'.osz')
      let lastError=failure('unavailable'),result
      for(const source of new Set(order)){
        if(typeof source!=='string'||!Object.hasOwn(urls,source))continue
        mirror=source
        bytes=total=0
        const timeout=AbortSignal.timeout(120000)
        const signal=AbortSignal.any([controller.signal,timeout])
        try{
          signal.throwIfAborted()
          emit('downloading')
          signal.throwIfAborted()
          await download(file,signal)
          signal.throwIfAborted()
          if(dest){
            await fs.rename(file,dest)
            result={state:'saved',setId}
          }else{
            emit('importing')
            result=await importSetDetailed(file,mapRoot,hasSet,setId)
          }
          break
        }catch(e){
          if(controller.signal.aborted)throw failure('cancelled')
          if(e.code==='size'||e.message==='size')throw failure('size')
          lastError=timeout.aborted?failure('timeout'):(e.code?e:failure('network'))
        }
      }
      if(!result)throw lastError
      if(!dest)await refresh()
      emit('done',result)
      return {ok:true,...result,mirror}
    }catch(e){
      emit(e.code==='cancelled'?'cancelled':'error',{error:e.code||'unavailable'})
      throw e
    }finally{
      jobs.delete(setId)
      if(stage)await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})
    }
  }
  async function importLocalOsz(paths){
    if(paths==null||Array.isArray(paths)&&!paths.length){
      const choice=await openDialog()
      paths=Array.isArray(choice)?choice:choice?.filePaths||[]
    }
    if(!Array.isArray(paths))throw failure('path')
    const results=[],errors=[]
    for(const file of paths){
      const name=typeof file==='string'?path.basename(file):''
      try{
        if(!name||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.osz')throw failure('path')
        const stat=await fs.lstat(file)
        if(!stat.isFile())throw failure('path')
        if(stat.size>limit)throw failure('size')
        results.push({file,name,...await importSetDetailed(file,mapRoot,hasSet)})
      }catch(e){errors.push({file,name,error:e.code||e.message})}
    }
    if(results.length)await refresh()
    return {ok:!!results.length,results,errors}
  }
  return {search,downloadAndImport,cancel,importLocalOsz}
}
module.exports={createService,parseSetId,buildOsuDirectQuery,normalizeSet,matchesFilters}
