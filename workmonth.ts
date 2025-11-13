/* eslint-disable @typescript-eslint/no-explicit-any */
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { visit } from 'unist-util-visit'
import { set, differenceInMinutes } from 'date-fns'

export class LineErrorInfo {
	tooltip: string | null = null
	lineNum: number | null = null
	insertLines: string[] = []
}

export class WorkMonth {
	heading = 'init'
	match: RegExpMatchArray | null = null
	year = 0
	month = 0
	dayEntries: DayEntry[] = []
	statedHours = 0
	actualHours = 0	
	errors: string[] = []
	invalidLines: LineErrorInfo[] = []
	
	static readonly REGEX = /^(?<year>\d+)_(?<month>\d+)/

	constructor(filename = 'invalid') {
		this.heading = filename
		this.match = this.heading.match(WorkMonth.REGEX)
		if (!this.match) {
			this.errors.push(`bad filename (year_month) format: ${this.heading}`)
			return
		}
		this.year = parseInt(this.match.groups?.year ?? '')
		if (isNaN(this.year)) {
			this.errors.push(`bad year: ${this.match.groups?.year}`)
		}
		this.month = parseInt(this.match.groups?.month ?? '')
		if (isNaN(this.month)) {
			this.errors.push(`bad year: ${this.match.groups?.month}`)
		}
	}

	addDayEntry(dayEntry: DayEntry) {
		this.actualHours += dayEntry.actualHours
		this.statedHours += dayEntry.statedHours
		this.dayEntries.push(dayEntry)
		if (!dayEntry.summary) {
			const errorInfo = new LineErrorInfo()
			errorInfo.tooltip = `no summary for day (${dayEntry.actualHours.toFixed(2)} hours)`
			errorInfo.lineNum = dayEntry.startLine
			const lines = [`Summary (${dayEntry.actualHours.toFixed(2)} hours):`]
			dayEntry.timeEntries.forEach(timeEntry => {
				timeEntry.bulletPoints.forEach(point => {
					lines.push(` - ${point}`)
				})
			})
			errorInfo.insertLines = lines
			this.invalidLines.push(errorInfo)
		}
		dayEntry.timeEntries.forEach(timeEntry => {
			if (timeEntry.errors.length === 0) return
			const errorInfo = new LineErrorInfo()
			errorInfo.tooltip = timeEntry.errors.join('\n')
			errorInfo.lineNum = timeEntry.startLine
			this.invalidLines.push(errorInfo)
		})
	}

}

export class DayEntry {
	heading = 'init'
	match: RegExpMatchArray | null = null
	day = 0
	dayName = 'init'
	statedHours = 0
	actualHours = 0
	errors: string[] = []
	startLine = 0
	endLine = 0
	timeEntries: TimeEntry[] = []
	bulletPoints: string[] = []
	summary: DaySummary | null = null

	static readonly REGEX = /(?<dayNumber>\d{2})\s+(?<dayName>\w+)/ 

	constructor(node: any) {
		this.heading = `${node.children?.[0]?.value}` || ''
		this.startLine = node.position?.start.line || -1
		this.endLine = node.position?.end.line || -1
		this.match = this.heading.match(DayEntry.REGEX)
		if (!this.match) {
			this.errors.push('bad day format')
			return
		} 
		this.day = parseInt(this.match.groups?.dayNumber ?? '')
		if (isNaN(this.day)) {
			this.errors.push('bad day number format')
		}
		this.dayName = this.match.groups?.dayName ?? ''		
		
	}

	addTimeEntry(timeEntry: TimeEntry) {
		this.actualHours += timeEntry.actualHours
		this.statedHours += timeEntry.statedHours
		this.timeEntries.push(timeEntry)
	}

}


export class DaySummary {
	heading = 'init'
	match: RegExpMatchArray | null = null
	hoursMatch: RegExpMatchArray | null = null
	statedHours = 0
	actualHours = 0
	valid = false
	error: string | null = 'init'
	startLine = 0
	endLine = 0
	bulletPoints: string[] = []

	static readonly REGEX = /Summary\s*(?<summary>.*)/
	static readonly HOURS_REGEX = /(?<statedHours>[\d.]+)\s*hours?/

	constructor(node: any) {
		this.heading = node.value
		this.endLine = node.position?.end.line || -1
		this.match = this.heading.match(DaySummary.REGEX)
		this.valid = this.match != null
		this.error = this.valid ? null : 'bad summary format'	
		
		if (this.match) {	
			this.valid = true
			this.error = null
			this.hoursMatch = (this.match.groups?.summary ?? '').match(DaySummary.HOURS_REGEX)
				if (this.hoursMatch) {
					this.statedHours = parseFloat(this.hoursMatch.groups?.statedHours ?? '')
				} else {
					this.valid = false
					this.error = 'bad summary hours format'
				}
		}
	}

	addList(node: any) {
		this.bulletPoints = extractBulletPoints(node)
	}
}

export class TimeEntry {
	heading = 'init'
	match: RegExpMatchArray | null = null
	hoursMatch: RegExpMatchArray | null = null
	statedHours = 0
	actualHours = 0
	errors: string[] = []
	startLine = 0
	endLine = 0
	timeEntries: TimeEntry[] = []
	bulletPoints: string[] = []

	static readonly REGEX = 
	/(?<startHour>\d{1,2})h(?<startMin>\d{2})\s*->\s*(?<endHour>\d{1,2})h(?<endMin>\d{2})\s*\((?<totalHours>.*)\)/

	static readonly HOURS_REGEX = /(?<statedHours>[\d.]+)\s*hours?/
	constructor(node: any) {
		this.heading = `${node.children[0]?.value}` || ''
		this.startLine = node.position?.start.line || -1
		this.endLine = node.position?.end.line || -1
		this.match = this.heading.match(TimeEntry.REGEX)
		if (!this.match) {
			this.errors.push('bad time format')
			return
		}
		
		const baseDate = new Date(2000, 0, 1)
		const [startHour, startMin, endHour, endMin, totalHours] = [
			parseInt(this.match.groups?.startHour ?? ''),
			parseInt(this.match.groups?.startMin ?? ''),
			parseInt(this.match.groups?.endHour ?? ''),
			parseInt(this.match.groups?.endMin ?? ''),
			this.match.groups?.totalHours ?? ''
		]
		const startDate = set(baseDate, {hours: startHour, minutes: startMin, seconds: 0})
		const endDate = set(baseDate, {hours: endHour, minutes: endMin, seconds: 0})
		const diffMinutes = differenceInMinutes(endDate, startDate)
		this.actualHours = parseFloat((diffMinutes/60).toFixed(2))
		if (isNaN(this.actualHours)) {
			this.errors.push(`actual hours calculation error`)
		}
		this.hoursMatch = totalHours.match(TimeEntry.HOURS_REGEX)
		if (!this.hoursMatch) {
			this.errors.push(`bad total hours format (actual hours: ${this.actualHours})`)
			return
		}
		this.statedHours = parseFloat(this.hoursMatch.groups?.statedHours ?? '')
		if (isNaN(this.statedHours)) {
			this.errors.push(`stated hours calculation error`)
		}
		if (this.actualHours !== this.statedHours) {
			this.errors.push(`stated hours (${this.statedHours}) dont match actual hours (${this.statedHours})`)
		}
		
	}

}


function extractTextFromNode(node: any): string {
	let text = ''
	if (node.type === 'text') return node.value
	
	if (node.children) {
		node.children.forEach((child: any) => {
			text += extractTextFromNode(child)
		})
	}
	return text.trim()
}

function extractBulletPoints(node: any): string[] {
	if (node.type !== 'list') return []
	return node.children.map(extractTextFromNode)
}

export function parseWorkMonth(filename: string, markdownContent: string): WorkMonth {
	const tree = unified().use(remarkParse).parse(markdownContent)
	const workMonth = new WorkMonth(filename)
	let currentDay: DayEntry | null = null
	let currentTime: TimeEntry | null = null

	let prevNodeSummary = false

	visit(tree, (node: any) => {
		let thisNodeSummary = false
		if (node.depth === 1 && node.type === 'heading') {
			const newDay = new DayEntry(node)
			if (currentDay) { 
				currentDay.endLine = newDay.startLine - 1
				workMonth.addDayEntry(currentDay)
			}
			currentDay = newDay
		} else if (node.depth === 2 && node.type === 'heading' && currentDay) {
			const newTime = new TimeEntry(node)
			currentDay.addTimeEntry(newTime)
			currentTime = newTime
		} else if (node.type === 'text') {
			const newSummary = new DaySummary(node)
			if (currentDay && !currentDay.summary && newSummary.match) {
				currentDay.summary = newSummary
				thisNodeSummary = true
			}
		} else if (node.type === 'list' && prevNodeSummary && currentDay && currentDay.summary) {
			currentDay.summary.addList(node)
		} else if (node.type === 'listItem' && !prevNodeSummary && currentTime) {
			const listItem = extractTextFromNode(node)
			currentTime.bulletPoints.push(listItem)
		}
		prevNodeSummary = thisNodeSummary
	})

	if (currentDay) {
		//@ts-ignore
		currentDay.endLine = tree.position?.end.line ?? -1
		workMonth.addDayEntry(currentDay)	
	}

	return workMonth
}




