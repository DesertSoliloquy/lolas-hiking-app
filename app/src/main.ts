import './lib/polyfills' // first: older web views
import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { installNetGuard } from './lib/net'

installNetGuard() // phone apps: no internet unless "Online" is on

// Ask the browser to keep our stored waypoints and tracks even when space runs low.
navigator.storage?.persist?.().catch(() => {})

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
