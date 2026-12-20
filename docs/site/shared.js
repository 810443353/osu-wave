// Shared by the demo and update history. The screenshot links also work without JS.
const box = document.querySelector('#lightbox')
const supportDialog = document.querySelector('#support')
for (const trigger of document.querySelectorAll('[aria-controls="support"]')) trigger.addEventListener('click', event => {
  if (!supportDialog?.showModal || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  supportDialog.showModal()
})
supportDialog?.addEventListener('click', event => {
  if (event.target !== supportDialog) return
  const rect = supportDialog.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) supportDialog.close()
})
for (const trigger of document.querySelectorAll('.screen, .release-image')) {
  trigger.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !box.showModal) return
    const shot = trigger.querySelector('img:not([hidden])')
    if (!shot) return
    event.preventDefault()
    const full = shot.cloneNode(true)
    full.loading = 'eager'
    box.querySelector('div').replaceChildren(full)
    box.showModal()
  })
}
box.onclick = () => box.close()
const languages = document.querySelector('.lang')
document.addEventListener('click', event => {
  if (!languages.contains(event.target)) languages.open = false
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && languages.open) {
    languages.open = false
    languages.querySelector('summary').focus()
  }
})

// The user homepage lives in a separate repository on the same origin.
if (location.pathname === '/' || location.pathname === '/index.html') {
  fetch(new URL('latest.json', document.currentScript.src), {credentials:'omit'})
    .then(response => response.ok ? response.json() : null)
    .then(latest => {
      if (!latest || !latest.tag || !latest.title) return
      document.querySelectorAll('[data-version]').forEach(el => { el.textContent = latest.tag })
      document.querySelector('[data-latest]').textContent = latest.title
    })
    .catch(() => {}) // Keep the published snapshot when offline.
}
