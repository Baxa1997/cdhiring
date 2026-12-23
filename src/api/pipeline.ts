import { stagesFor } from '@/domain/driver'
import { ApiError } from '@/mocks/db'
import type { Db } from '@/mocks/seed'
import { isoDay } from '@/lib/date'

/** Moves a submitted driver to another stage. Recruiter and carrier share the same board. */
export function moveApplication(db: Db, driverId: string, stage: number, by: string) {
  const app = db.applications.find((a) => a.driverId === driverId)
  const driver = db.drivers.find((d) => d.id === driverId)
  if (!app || !driver?.type || app.declined) throw new ApiError('This driver is not in the hiring pipeline.')
  const last = stagesFor(driver.type).length - 1
  if (stage < 0 || stage > last) throw new ApiError('Unknown hiring stage.')
  if (stage === app.stage) return
  const offer = db.offers.find((o) => o.id === app.offerId)
  if (stage === last) {
    app.hiredOn = isoDay()
    if (offer) offer.openings = Math.max(0, offer.openings - 1)
  } else if (app.hiredOn) {
    app.hiredOn = null
    if (offer) offer.openings += 1
  }
  app.stage = stage
  app.updatedBy = by
}
