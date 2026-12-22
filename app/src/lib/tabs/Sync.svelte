<script lang="ts">
  // Optional account, to keep waypoints and tracks the same on the website and your phones.
  import { settings, saveSettings } from '../settings.svelte'
  import { fmtDateTime } from '../geo/format'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { toast } from '../ui/state.svelte'
  import { wipeAllLocal } from '../data/store.svelte'
  import {
    account, deleteAccount, forgotPassword, register, resendEmail, ServerError, signIn, signOut, syncNow,
  } from '../sync/sync.svelte'

  let mode: 'signin' | 'signup' = $state('signin')
  let email = $state('')
  let password = $state('')
  let note = $state('')
  let error = $state('')
  let unverified = $state(false)
  let delPassword = $state('')
  let showDelete = $state(false)

  async function run(fn: () => Promise<unknown>) {
    error = ''
    note = ''
    unverified = false
    try {
      await fn()
    } catch (e) {
      error = (e as Error).message
      unverified = e instanceof ServerError && e.unverified
    }
  }

  const submit = (e: Event) => {
    e.preventDefault()
    return run(async () => {
      if (mode === 'signup') {
        note = (await register(email.trim(), password)).message
        mode = 'signin'
      } else {
        await signIn(email.trim(), password)
        password = ''
        toast('Signed in. Tap "Sync now" to copy your things to the server.')
      }
    })
  }

  const doSync = () =>
    run(async () => {
      const r = await syncNow()
      const bits = [`${r.sent} changes sent`, `${r.received} received`]
      if (r.tracksUp) bits.push(`${r.tracksUp} ${r.tracksUp === 1 ? 'track' : 'tracks'} uploaded`)
      if (r.tracksDown) bits.push(`${r.tracksDown} ${r.tracksDown === 1 ? 'track' : 'tracks'} downloaded`)
      note = `Sync finished: ${bits.join(', ')}.`
      if (r.problems.length) error = `Some tracks did not sync: ${r.problems.join(' ')}`
    })

  let alsoLocal = $state(false)

  async function doDelete() {
    const ok = await confirmDialog({
      title: 'Delete your account?',
      message: alsoLocal
        ? 'Your account and every waypoint and track stored on the server will be deleted, and so will every waypoint, track and category on this device. This cannot be undone.'
        : 'Your account and every waypoint and track stored on the server will be deleted. The copies on this device stay. This cannot be undone.',
      confirmLabel: 'Delete account',
      danger: true,
    })
    if (ok !== true) return
    await run(async () => {
      note = await deleteAccount(delPassword)
      if (alsoLocal) {
        const n = await wipeAllLocal()
        note += ` ${n} ${n === 1 ? 'item was' : 'items were'} deleted from this device too.`
      }
      delPassword = ''
      alsoLocal = false
      showDelete = false
    })
  }
</script>

<article class="page">
  <h1>Sync</h1>
  <p class="muted">
    An account is optional. It keeps your waypoints and tracks the same on the website and your phones.
    The app only talks to the server when you tap a button here, never on its own.
  </p>

  {#if account.saved}
    <div class="group">
      <p>Signed in as <strong data-testid="sync-email">{account.saved.email}</strong></p>
      <p class="muted small">
        Last synced: {account.saved.lastSync ? fmtDateTime(account.saved.lastSync) : 'never'}
      </p>
      <div class="row wrap">
        <button class="btn primary" onclick={doSync} disabled={!!account.busy} data-testid="sync-now">{#if account.busy}<span class="spin"></span>{account.busy}{:else}Sync now{/if}</button>
        <button class="btn" onclick={() => run(signOut)} disabled={!!account.busy}>Sign out</button>
      </div>
    </div>
  {:else}
    <form class="group" onsubmit={submit}>
      <div class="row">
        <button type="button" class="btn small" class:primary={mode === 'signin'} onclick={() => (mode = 'signin')}>Sign in</button>
        <button type="button" class="btn small" class:primary={mode === 'signup'} onclick={() => (mode = 'signup')} data-testid="mode-signup">Create account</button>
      </div>
      <label class="field">Email <input type="email" bind:value={email} autocomplete="email" required data-testid="sync-email-input" /></label>
      <label class="field">
        Password {#if mode === 'signup'}<span class="muted small">(at least 10 characters)</span>{/if}
        <input type="password" bind:value={password} autocomplete={mode === 'signup' ? 'new-password' : 'current-password'} minlength={mode === 'signup' ? 10 : undefined} required data-testid="sync-password" />
      </label>
      <div class="row wrap">
        <button class="btn primary" disabled={!!account.busy} data-testid="sync-submit">{#if account.busy}<span class="spin"></span>{account.busy}{:else}{mode === 'signup' ? 'Create account' : 'Sign in'}{/if}</button>
        {#if mode === 'signin'}
          <button type="button" class="btn" disabled={!email.trim() || !!account.busy} onclick={() => run(async () => (note = (await forgotPassword(email.trim())).message))}>Forgot password</button>
        {/if}
      </div>
      {#if mode === 'signup'}
        <p class="muted small">We email you a link to confirm the address. The server stores only your email, a scrambled copy of your password, and the waypoints and tracks you sync.</p>
      {/if}
    </form>
  {/if}

  {#if note}<p class="notice" data-testid="sync-note">{note}</p>{/if}
  {#if error}
    <p class="notice error" data-testid="sync-error">{error}</p>
    {#if unverified}
      <button class="btn" onclick={() => run(async () => (note = (await resendEmail(email.trim())).message))}>Send the email again</button>
    {/if}
  {/if}

  <details class="group">
    <summary>Server and account settings</summary>
    <label class="field">
      Sync server address
      <input bind:value={settings.syncUrl} onchange={saveSettings} disabled={!!account.saved} data-testid="sync-url" />
    </label>
    <p class="muted small">Leave this as it is unless you run your own server (see the server folder on GitHub). Sign out to change it.</p>
    {#if account.saved}
      {#if showDelete}
        <label class="field">Your password <input type="password" bind:value={delPassword} autocomplete="current-password" /></label>
        <label class="also"><input type="checkbox" bind:checked={alsoLocal} data-testid="delete-also-local" /> Also delete all waypoints, tracks and categories on this device</label>
        <button class="btn danger" onclick={doDelete} disabled={!delPassword}>Delete my account</button>
      {:else}
        <button class="btn danger" onclick={() => (showDelete = true)}>Delete account…</button>
      {/if}
    {/if}
  </details>
</article>

<style>
  .also { display: flex; gap: 8px; align-items: flex-start; margin: 0 0 0.75rem; }
  .error {
    border-color: #d62828;
  }
  details summary {
    cursor: pointer;
    font-weight: 600;
  }
</style>
