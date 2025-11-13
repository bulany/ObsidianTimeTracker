
import { WorkMonth } from 'workmonth'
import { format } from 'date-fns'

const GST_RATE = 11

export class Invoice {
  template = 'init'
  invoiceID = 'init'
  idPrefixMatch: RegExpMatchArray | null = null
  idPrefix = 'init'
  invoiceNumber = 'init'
  filename = 'init'
  invoiceDate = format(new Date(), 'dd/MM/yyyy')
  hourlyRateMatch: RegExpMatchArray | null = null
  hourlyRate = 0.0
  hourlyGst = 0.0
  totalHours = 0.0
  totalDue = 0.0
  totalGst = 0.0
  workMonth = new WorkMonth()
  content = 'init'
  errors: string[] = []

  static readonly PREFIX_REGEX = /{{invoice_id_prefixed_with=(?<prefix>.+)}}/
  static readonly RATE_REGEX = /{{dev_unit_price=(?<rate>[\d.]+)}}/

  constructor(workMonth: WorkMonth, templateContent: string) {
    this.workMonth = workMonth
    this.template = templateContent

    this.invoiceID = workMonth.heading
    this.idPrefixMatch = templateContent.match(Invoice.PREFIX_REGEX)
    if (this.idPrefixMatch) {
      this.idPrefix = this.idPrefixMatch.groups?.prefix ?? ''
    } else {
      this.errors.push('no invoice_id_prefixed_with found in template')
    }
    this.invoiceNumber = `${this.idPrefix}_${this.invoiceID}`
    
    this.filename = `Invoice_${this.invoiceNumber}.md`
    
    this.hourlyRateMatch = templateContent.match(Invoice.RATE_REGEX)
    if (this.hourlyRateMatch) {
      this.hourlyRate = parseFloat(this.hourlyRateMatch.groups?.rate ?? '')
      if (isNaN(this.hourlyRate)) {
        this.errors.push('bad format for dev_unit_price in template')
      }
    } else {
      this.errors.push('no dev_unit_price found in template')
    }

    this.hourlyGst = this.hourlyRate / GST_RATE
    this.totalHours = this.workMonth.actualHours
    this.totalDue = this.totalHours * this.hourlyRate
    this.totalGst = this.totalDue / GST_RATE


    const devlog: string[] = []
    this.workMonth.dayEntries.forEach(dayEntry => {
      const tasks = dayEntry.summary?.bulletPoints.join('; ')
      const date =`${dayEntry.day}/${this.workMonth.month}/${this.workMonth.year}`
      const line = `${date}: ${tasks} (${dayEntry.actualHours.toFixed(2)} h)`
      devlog.push(line)
    })

    this.content = templateContent
      .replace(/{{todays_date}}/g, this.invoiceDate)
			.replace(Invoice.PREFIX_REGEX, this.invoiceNumber)
			.replace(/{{dev_hours}}/g, this.totalHours.toFixed(2))
			.replace(Invoice.RATE_REGEX, this.hourlyRate.toFixed(2))
			.replace(/{{dev_unit_gst}}/g, this.hourlyGst.toFixed(2))
			.replace(/{{dev_total}}/g, this.totalDue.toFixed(2))
			.replace(/{{gst_total}}/g, this.totalGst.toFixed(2))
			.replace(/{{dev_log}}/g, devlog.join('\n'))
  }
}
