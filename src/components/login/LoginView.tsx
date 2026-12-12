import { ArrowLeft, ArrowRight, KeyRound, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { addAccount } from '@/state/actions'
import { setApp, useApp } from '@/state/store'
import { fetchApiKey, getServerSettings, normalizeRealmUrl, ZulipClient } from '@/zulip/client'
import type { ServerSettings } from '@/zulip/types'
import { initials } from '@/lib/format'

type Server = { url: string; settings: ServerSettings; icon: string | null }

export function LoginView() {
  const hasAccounts = useApp((s) => s.accounts.length > 0)
  const [server, setServer] = useState<Server | null>(null)

  return (
    <div className="flex h-full flex-col">
      <div data-tauri-drag-region className="h-11 shrink-0" />
      <div className="flex flex-1 items-center justify-center pb-16">
        <div className="w-[360px]">
          {server ? (
            <CredentialsStep server={server} onBack={() => setServer(null)} />
          ) : (
            <ServerStep onFound={setServer} />
          )}
          {hasAccounts && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-6 w-full text-muted-foreground"
              onClick={() => setApp((s) => void (s.addingAccount = false))}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function ServerStep({ onFound }: { onFound: (s: Server) => void }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    let url: string
    try {
      url = normalizeRealmUrl(value)
    } catch {
      setError('Enter a valid server address.')
      return
    }
    setBusy(true)
    try {
      const settings = await getServerSettings(url)
      const realmUrl = settings.realm_url ?? settings.realm_uri ?? url
      const icon = settings.realm_icon ? new URL(settings.realm_icon, realmUrl).toString() : null
      onFound({ url: normalizeRealmUrl(realmUrl), settings, icon })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="space-y-1.5 text-center">
        <h1 className="text-xl font-medium tracking-tight">Sign in to Zulip</h1>
        <p className="text-muted-foreground">Enter the address of your organization.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="server">Server</Label>
        <Input
          id="server"
          autoFocus
          placeholder="your-org.zulipchat.com"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {error && <p className="text-destructive">{error}</p>}
      </div>
      <Button type="submit" disabled={busy || !value.trim()}>
        {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
        Continue
      </Button>
    </form>
  )
}

function CredentialsStep({ server, onBack }: { server: Server; onBack: () => void }) {
  const methods = server.settings.authentication_methods
  const passwordAllowed = Boolean(methods.password || methods.email || methods.ldap)
  const [mode, setMode] = useState<'password' | 'apikey'>(passwordAllowed ? 'password' : 'apikey')
  const [email, setEmail] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const external = server.settings.external_authentication_methods ?? []

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      let apiKey: string
      let userEmail: string
      let userId: number
      if (mode === 'password') {
        const res = await fetchApiKey(server.url, email.trim(), secret)
        apiKey = res.api_key
        userEmail = res.email
        userId = res.user_id
      } else {
        apiKey = secret.trim()
        const me = await new ZulipClient({ realmUrl: server.url, email: email.trim(), apiKey }).getOwnUser()
        userEmail = me.email
        userId = me.user_id
      }
      await addAccount({
        realmUrl: server.url,
        email: userEmail,
        apiKey,
        userId,
        realmName: server.settings.realm_name,
        realmIcon: server.icon,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 text-center">
        <Avatar className="size-12 rounded-xl">
          {server.icon && <AvatarImage src={server.icon} />}
          <AvatarFallback className="rounded-xl">{initials(server.settings.realm_name)}</AvatarFallback>
        </Avatar>
        <div className="space-y-1">
          <h1 className="text-xl font-medium tracking-tight">{server.settings.realm_name}</h1>
          <p className="text-muted-foreground">{new URL(server.url).host}</p>
        </div>
      </div>

      {server.url.startsWith('http://') && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
          This server does not use HTTPS. Your credentials go over the network without encryption.
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          autoFocus
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoCapitalize="off"
          spellCheck={false}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="secret">{mode === 'password' ? 'Password' : 'API key'}</Label>
        <Input
          id="secret"
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          spellCheck={false}
        />
        {mode === 'apikey' && (
          <p className="text-muted-foreground">
            Find your API key in Zulip under Settings → Account &amp; privacy → API key.
            {external.length > 0 && ` Use this for organizations that sign in with ${external.map((m) => m.display_name).join(', ')}.`}
          </p>
        )}
        {error && <p className="text-destructive">{error}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={busy || !email.trim() || !secret}>
          {busy && <Loader2 className="animate-spin" />}
          Sign in
        </Button>
        <div className="flex justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft />
            Back
          </Button>
          {passwordAllowed && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode(mode === 'password' ? 'apikey' : 'password')
                setSecret('')
                setError(null)
              }}
            >
              <KeyRound />
              {mode === 'password' ? 'Use an API key' : 'Use a password'}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
