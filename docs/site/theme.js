// Apply the saved palette before the first paint, including on language changes.
;(()=>{
  const root=document.documentElement
  const key='osuwave.site.theme'
  const meta=document.querySelector('meta[name=theme-color]')
  const labels={
    ru:{light:'Включить светлую тему',dark:'Включить тёмную тему'},
    en:{light:'Switch to light mode',dark:'Switch to dark mode'},
    ja:{light:'ライトモードに切り替える',dark:'ダークモードに切り替える'}
  }[root.lang]
  let button
  function apply(mode){
    root.dataset.mode=mode==='dark'?'dark':'light'
    const light=root.dataset.mode==='light'
    meta.content=light?'#f5f8ff':'#0c1428'
    if(button){
      button.title=light?labels.dark:labels.light
      button.setAttribute('aria-label',button.title)
    }
  }
  let saved
  try{saved=localStorage.getItem(key)}catch{}
  apply(saved)
  document.addEventListener('DOMContentLoaded',()=>{
    button=document.getElementById('theme-switch')
    apply(root.dataset.mode)
    button.hidden=false
    button.onclick=()=>{
      const change=()=>{
        apply(root.dataset.mode==='light'?'dark':'light')
        try{localStorage.setItem(key,root.dataset.mode)}catch{}
      }
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)return change()
      if(document.startViewTransition){
        document.startViewTransition(change)
      }else{
        root.classList.add('changing-theme')
        change()
        setTimeout(()=>root.classList.remove('changing-theme'),350)
      }
    }
  })
  window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue)})
})()
