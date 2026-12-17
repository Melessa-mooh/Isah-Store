import { ActionForm } from '../../shared/action-form'
import { dateLabel, money, useApi } from '../../shared/api'
import { QueryView } from '../../shared/ui'
type Application = {
  id: string
  status: string
  approvedLimit: number
  dueDate: string
  terms: string
}
export function CreditApplication() {
  const request = useApi<Application | null>('/me/credit/application')
  return (
    <section className="panel section">
      <h2>Apply for Utang</h2>
      <QueryView result={request}>
        {(row) =>
          row?.status === 'PENDING' ? (
            <p>Waiting for the store owner to verify your identity.</p>
          ) : row?.status === 'OFFERED' ? (
            <ActionForm
              key={row.id}
              path={'/me/credit/applications/' + row.id + '/sign'}
              multipart
              submit="Sign and activate credit"
            >
              <p>
                {money.format(row.approvedLimit)} limit · Due{' '}
                {dateLabel(row.dueDate)}
              </p>
              <p>{row.terms}</p>
              <label>
                Signature image
                <input
                  type="file"
                  name="signature"
                  required
                  accept="image/png,image/jpeg,image/webp"
                />
              </label>
              <label className="check">
                <input name="accept" type="checkbox" value="yes" required />I
                accept this agreement and authorize storage of my signature in
                the signed PDF.
              </label>
            </ActionForm>
          ) : (
            <ActionForm
              path="/me/credit/apply"
              multipart
              submit="Submit credit application"
            >
              {row?.status === 'DECLINED' && (
                <p>Your last request was declined.</p>
              )}
              <label>
                Requested limit in pesos
                <input
                  name="requestedLimit"
                  type="number"
                  min=".01"
                  step=".01"
                  required
                />
              </label>
              <label>
                Requested due date
                <input name="requestedDueDate" type="date" required />
              </label>
              <label>
                Identity photo (up to 5 MB)
                <input
                  name="photo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required
                />
              </label>
              <label className="check">
                <input type="checkbox" name="consent" value="yes" required />I
                authorize the owner to review my account and photo to verify my
                identity. The photo is removed after review.
              </label>
            </ActionForm>
          )
        }
      </QueryView>
    </section>
  )
}
