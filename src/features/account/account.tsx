import { CreditApplication } from './credit-application'
import { useAccount } from './session'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { Bell, FileText, Gift, History, Lightbulb, UserRound } from 'lucide-react'
import { api, dateLabel, items, label, money, patch, post, useApi, type Account, usePaged } from '../../shared/api'
import { Empty, Failure, PageTitle, QueryView } from '../../shared/ui'

export function Auth({ register = false }: { register?: boolean }) {
  const [params] = useSearchParams()
  const [problem,setProblem]=useState<unknown>()
  if(params.get('factor')==='owner')return <section className="form-page">
    <PageTitle title="Verify owner sign-in"/>
    <form className="panel form-stack" onSubmit={async event=>{
      event.preventDefault()
      try {
        await api('/auth/owner-factor',post({token:new FormData(event.currentTarget).get('token')}))
        window.location.replace('/owner')
      } catch(error){setProblem(error)}
    }}>
      <label>Authenticator code<input name="token" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6}"/></label>
      {Boolean(problem)&&<Failure error={problem}/>}
      <button className="button primary">Verify</button><Link to="/signin">Restart sign-in</Link>
    </form>
  </section>
  const errors: Record<string, string> = {
    configuration: 'Google sign-in needs to be configured by the store owner.',
    expired: 'Your sign-in request expired. Please try again.',
    cancelled: 'Google sign-in was cancelled.',
    failed: 'Google could not verify your account. Please try again.',
  }
  const error = errors[params.get('google') || '']
  return <section className="form-page">
    <PageTitle section={params.get('role') === 'owner' ? 'OWNER WORKSPACE' : 'YOUR ACCOUNT'} title={register ? 'Create an account' : 'Sign in'} />
    <div className="panel form-stack">
      <p>{register ? 'Use your Google account to join Isah Store.' : 'Use your Google account to access Isah Store.'}</p>
      {error && <p role="alert">{error}</p>}
      <a className="button secondary" href="/api/v1/auth/google">Continue with Google</a>
    </div>
  </section>
}
const accountLinks = [
  ['/profile', 'Profile', UserRound], ['/credit', 'Credit & agreements', FileText],
  ['/recommendations', 'Suggest a product', Lightbulb], ['/gifts', 'Gifts', Gift],
  ['/history', 'Transaction history', History], ['/notifications', 'Notifications', Bell],
] as const
export function More() {
  const account = useAccount()
  return <><PageTitle section="YOUR ACCOUNT" title="More" /><div className="shortcuts">{accountLinks.map(([to, title, Icon]) => <Link className="shortcut" to={to} key={to}><span className="shortcut-icon mint"><Icon size={22} /></span><strong>{title}</strong></Link>)}</div>{account?.role === 'OWNER' && <Link className="button secondary" to="/owner">Owner workspace</Link>}</>
}
export function Profile() {
  const account = useApi<Account>('/me')
  return <><PageTitle title="Profile" /><QueryView result={account}>{(data) => <dl className="panel details"><div><dt>Legal name</dt><dd>{data.legalName}</dd></div><div><dt>Email</dt><dd>{data.email || 'Unlisted'}</dd></div><div><dt>Mobile number</dt><dd>{data.phone || 'Unlisted'}</dd></div></dl>}</QueryView></>
}

type Credit = { approvedLimit: number; outstanding: number; availableCredit: number; usableCredit: number; dueDate?: string; status: string }
type Agreement = { id: string; status: string; termsVersion: string }
export function CreditPage() {
  const account = useApi<Credit | null>('/me/credit')
  const agreements = usePaged<Agreement>('/me/agreements')
  return <><PageTitle title="Credit & agreements" />
    <QueryView result={account}>{(data) => data ? <section className="panel"><div className="section-heading"><h2>Credit utilization</h2><span className="pill">{label(data.status)}</span></div><progress aria-label="Credit utilization" value={Math.min(data.outstanding, data.approvedLimit)} max={data.approvedLimit || 1} />
      <dl className="details"><div><dt>Approved limit</dt><dd>{money.format(data.approvedLimit)}</dd></div><div><dt>Outstanding</dt><dd>{money.format(data.outstanding)}</dd></div><div><dt>Available credit</dt><dd>{money.format(data.availableCredit)}</dd></div><div><dt>Usable credit</dt><dd>{money.format(data.usableCredit)}</dd></div>{data.dueDate && <div><dt>Due date</dt><dd>{dateLabel(data.dueDate)}</dd></div>}</dl>
    </section> : <CreditApplication />}</QueryView>
    <section className="section"><h2>Agreements</h2><QueryView result={agreements}>{(data) => items(data).length ? <ul className="records">{items(data).map((entry) => <li key={entry.id}><span>Terms {entry.termsVersion} · {label(entry.status)}</span><a className="button secondary" href={'/api/v1/me/agreements/' + encodeURIComponent(entry.id) + '/download'}>Download</a></li>)}</ul> : <Empty title="No agreements" />}</QueryView></section>
  </>
}
type Notice = { id: string; title?: string; message?: string; type: string; readAt?: string; createdAt: string }
export function Notifications({ owner = false }: { owner?: boolean }) {
  const path = owner ? '/owner/notifications' : '/me/notifications'
  const notices = usePaged<Notice>(path)
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState<string>()
  async function mark(id: string) {
    setError(undefined); setPending(id)
    try { await api(path + '/' + encodeURIComponent(id) + '/read', patch({})); await notices.refetch() }
    catch (problem) { setError(problem) } finally { setPending(undefined) }
  }
  return <><PageTitle title="Notifications" />{Boolean(error) && <Failure error={error} />}<QueryView result={notices}>{(data) => items(data).length ? <ul className="records">{items(data).map((entry) => <li key={entry.id}><div><strong>{entry.title || label(entry.type)}</strong>{entry.message && <p>{entry.message}</p>}<small>{dateLabel(entry.createdAt)}</small></div>{!entry.readAt && <button className="button secondary" disabled={pending !== undefined} onClick={() => void mark(entry.id)}>Mark as read</button>}</li>)}</ul> : <Empty title="No notifications" />}</QueryView></>
}
type Suggestion = {id: string; productName: string; status: string}
export function Recommendations() {
  const records = usePaged<Suggestion>('/me/recommendations')
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState(false)
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setError(undefined); setPending(true)
    try { await api('/recommendations', post(Object.fromEntries(new FormData(form)))); form.reset(); await records.refetch() }
    catch (problem) { setError(problem) } finally { setPending(false) }
  }
  return <><PageTitle title="Suggest a product" /><form className="panel form-stack form-page" onSubmit={send}><label>Product name<input name="productName" required /></label><label>Variant<input name="variant" /></label><label>Reason<textarea name="reason" rows={3} /></label>{Boolean(error) && <Failure error={error} />}<button className="button primary" disabled={pending}>Send suggestion</button></form><section className="section"><h2>Your suggestions</h2><QueryView result={records}>{(data) => items(data).length ? <ul className="records">{items(data).map((entry) => <li key={entry.id}>{entry.productName}<span className="pill">{label(entry.status)}</span></li>)}</ul> : <Empty title="No suggestions yet" />}</QueryView></section></>
}
type GiftRecord = {stars?:number; minimumStars?:number; id: string; campaignName: string; status: string; endDate?: string}
export function Gifts() {
  const records = usePaged<GiftRecord>('/me/gifts')
  return <><PageTitle title="Gifts" description="View your gift awards and collect eligible gifts in store." /><QueryView result={records}>{(data) => items(data).length ? <ul className="records">{items(data).map((entry) => <li key={entry.id}><div><strong>{entry.campaignName}</strong>{entry.minimumStars && <p>{entry.stars} / {entry.minimumStars} stars</p>}{entry.endDate && <p>Ends {dateLabel(entry.endDate)}</p>}</div><span className="pill">{label(entry.status)}</span></li>)}</ul> : <Empty title="No gift awards" />}</QueryView></>
}

