// Shows notifications about online games. Registered only by players who ask for them.
// It does not touch the network: the game itself always comes from the server.
const TEXT = {
  turn: 'თქვენი სვლაა',
  joined: 'მეტოქე შემოგიერთდათ',
  over: 'თამაში დასრულდა',
  challenge: 'მეგობარმა თამაშში გამოგიწვიათ',
  friend: 'მეგობრობას გთხოვენ',
  matched: 'მეტოქე მოიძებნა',
  rematch: 'მეტოქეს კიდევ ერთი თამაში სურს',
}

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

/** Asks a page whether it shows the game; its address here is only the one it started with. */
const shows = (client, game) =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = (event) => resolve(event.data)
    setTimeout(() => resolve(false), 500)
    client.postMessage({ shows: game }, [port2])
  })

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => {
  const { game, event: kind } = event.data.json()
  event.waitUntil(
    (async () => {
      // Someone looking at the game sees the move itself.
      const visible = (await windows()).filter((client) => client.visibilityState === 'visible')
      if (game && (await Promise.all(visible.map((client) => shows(client, game)))).includes(true)) return
      await self.registration.showNotification('სიტყვა სიტყვაზე', {
        body: TEXT[kind],
        lang: 'ka',
        icon: 'icon-192.png',
        // One notification per game, the latest.
        tag: game ?? kind,
        renotify: true,
        data: { game },
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { game } = event.notification.data
  event.waitUntil(
    (async () => {
      const [open] = await windows()
      if (!open) return self.clients.openWindow(game ? `./#game=${game}` : './#friends')
      open.postMessage({ open: game })
      await open.focus()
    })(),
  )
})
