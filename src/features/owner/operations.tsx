import { useState } from 'react'
import { ActionForm } from '../../shared/action-form'
import { Dropdown } from '../../shared/dropdown'
import {
  dateLabel,
  items,
  label,
  money,
  useApi,
  usePaged,
} from '../../shared/api'
import { QueryView } from '../../shared/ui'

type Application = {
  id: string
  customerName: string
  requestedLimit: number
  requestedDueDate: string
  status: string
}
export function ApplicationReview({ row }: { row: Application }) {
  const path = '/owner/credit/applications/' + encodeURIComponent(row.id)
  return (
    <details className="panel">
      <summary>
        {row.customerName} · {money.format(row.requestedLimit)} ·{' '}
        {dateLabel(row.requestedDueDate)} · {label(row.status)}
      </summary>
      {row.status === 'SIGNED' && (
        <a href={'/api/v1/owner/agreements/' + row.id + '/download'}>
          Download signed agreement
        </a>
      )}
      {row.status === 'PENDING' && (
        <>
          <a
            target="_blank"
            rel="noreferrer"
            href={'/api/v1' + path + '/photo'}
          >
            Review identity photo
          </a>
          <ActionForm
            path={path + '/review'}
            submit="Send offer"
            payload={(data) => ({
              ...Object.fromEntries(data),
              decision: 'OFFER',
              identityVerified: data.has('identityVerified'),
            })}
          >
            <label>
              Approved limit
              <input
                type="number"
                name="approvedLimit"
                step=".01"
                min=".01"
                max={row.requestedLimit}
                required
              />
            </label>
            <label>
              Due date
              <input
                type="date"
                name="dueDate"
                defaultValue={row.requestedDueDate}
                required
              />
            </label>
            <label className="check">
              <input type="checkbox" name="identityVerified" required />I
              verified this customer in person.
            </label>
          </ActionForm>
          <ActionForm
            path={path + '/review'}
            submit="Decline request"
            payload={() => ({ decision: 'DECLINE' })}
          >
            <label className="check">
              <input type="checkbox" required />
              Confirm decline
            </label>
          </ActionForm>
        </>
      )}
    </details>
  )
}

type Campaign = {
  id: string
  campaignName: string
  minimumStars: number
  endDate: string
}
type Customer = { id: string; legalName: string; email?: string }
type Gift = {
  id: string
  userId: string
  campaignName: string
  stars: number
  status: string
  campaignId: string
}
export function StoreSettings() {
  const campaigns = useApi<Campaign[]>('/owner/campaigns')
  const customers = usePaged<Customer>('/owner/customers')
  const [campaign, setCampaign] = useState('')
  const [customer, setCustomer] = useState('')
  const gifts = usePaged<Gift>(
    '/owner/gifts?userId=' +
      encodeURIComponent(customer) +
      '&campaignId=' +
      encodeURIComponent(campaign),
    Boolean(customer && campaign),
  )
  const path = '/owner/campaigns/' + campaign
  const gift = items(gifts.data).find(
    (g) => g.campaignId === campaign && g.userId === customer,
  )
  return (
    <section className="section form-stack">
      <details className="panel">
        <summary>Payment settings</summary>
        <ActionForm
          path="/owner/payment-methods"
          submit="Save receiving account"
          payload={(data) => ({
            ...Object.fromEntries(data),
            active: data.has('active'),
          })}
        >
          <label>
            Payment method
            <Dropdown
              name="type"
              label="Payment method"
              options={[
                { value: 'GCASH', label: 'GCash' },
                { value: 'BANK_TRANSFER', label: 'Bank transfer' },
              ]}
            />
          </label>
          <label>
            Receiving account instructions
            <input name="recipientDisplay" maxLength={160} required />
          </label>
          <label className="check">
            <input type="checkbox" name="active" />
            Enable for customers
          </label>
        </ActionForm>
      </details>
      <details className="panel">
        <summary>Christmas gifts and stars</summary>
        <ActionForm
          path="/owner/campaigns"
          submit="Create campaign"
          payload={(d) => ({
            ...Object.fromEntries(d),
            minimumStars: Number(d.get('minimumStars')),
          })}
        >
          <label>
            Campaign and gift name
            <input name="campaignName" required maxLength={160} />
          </label>
          <label>
            Stars required
            <input
              name="minimumStars"
              type="number"
              min="1"
              max="10000"
              required
            />
          </label>
          <label>
            Claim by
            <input name="endDate" type="date" required />
          </label>
        </ActionForm>
        <QueryView result={campaigns}>
          {(rows) => (
            <label>
              Campaign
              <Dropdown
                label="Campaign"
                value={campaign}
                onChange={setCampaign}
                options={[
                  { value: '', label: 'Choose a campaign' },
                  ...rows.map((c) => ({
                    value: c.id,
                    label: c.campaignName + ' · ' + c.minimumStars + ' stars',
                  })),
                ]}
              />
            </label>
          )}
        </QueryView>
        <QueryView result={customers}>
          {(data) => (
            <label>
              Customer
              <Dropdown
                label="Customer"
                value={customer}
                onChange={setCustomer}
                options={[
                  { value: '', label: 'Choose customer' },
                  ...items(data).map((c) => ({
                    value: c.id,
                    label: c.legalName + ' ' + (c.email ?? ''),
                  })),
                ]}
              />
            </label>
          )}
        </QueryView>
        {customer && campaign && (
          <QueryView result={gifts}>
            {() =>
              customer && campaign ? (
                <div key={customer + campaign}>
                  <p>
                    {gift?.stars ?? 0} stars ·{' '}
                    {label(gift?.status ?? 'EARNING')}
                  </p>
                  {gift?.status === 'ELIGIBLE' ? (
                    <ActionForm
                      path={path + '/claim'}
                      submit="Record gift collection"
                      payload={() => ({ userId: customer })}
                    >
                      <label className="check">
                        <input type="checkbox" required />
                        Gift handed to customer
                      </label>
                    </ActionForm>
                  ) : (
                    gift?.status !== 'CLAIMED' && (
                      <ActionForm
                        path={path + '/stars'}
                        submit="Award stars"
                        payload={(d) => ({
                          userId: customer,
                          stars: Number(d.get('stars')),
                        })}
                      >
                        <label>
                          Stars to add
                          <input
                            name="stars"
                            type="number"
                            min="1"
                            max="10000"
                            required
                          />
                        </label>
                      </ActionForm>
                    )
                  )}
                </div>
              ) : null
            }
          </QueryView>
        )}
      </details>
    </section>
  )
}

type Preview = {
  token: string
  rows: {
    variantId: string
    product: string
    variant: string
    quantity: number
  }[]
}
export function Delivery() {
  const [preview, setPreview] = useState<Preview>()
  return (
    <details className="panel">
      <summary>Receive stock from PDF</summary>
      <p>
        Use variant IDs from the inventory export. Text PDFs only, up to 3 MB
        and 100 delivery lines. Start with this exact heading, then one ID and
        positive quantity per line.
      </p>
      <code>Variant ID | Quantity received</code>
      {preview ? (
        <>
          <ul>
            {preview.rows.map((r) => (
              <li key={r.variantId}>
                {r.product} · {r.variant} +{r.quantity}
              </li>
            ))}
          </ul>
          <ActionForm
            path="/owner/inventory/import/confirm"
            payload={() => ({ token: preview.token })}
            submit="Receive these quantities"
            after={() => setPreview(undefined)}
          >
            <label className="check">
              <input type="checkbox" required />I checked the delivery
              quantities.
            </label>
          </ActionForm>
          <button
            className="button secondary"
            onClick={() => setPreview(undefined)}
          >
            Discard preview
          </button>
        </>
      ) : (
        <ActionForm
          path="/owner/inventory/import"
          multipart
          submit="Preview delivery"
          after={(r) => setPreview(r as Preview)}
        >
          <input
            aria-label="Delivery PDF"
            name="file"
            type="file"
            accept="application/pdf"
            required
          />
        </ActionForm>
      )}
    </details>
  )
}
