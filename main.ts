import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { visit } from 'unist-util-visit'
import { set, parse, differenceInMinutes, format } from 'date-fns'


// Remember to rename these classes and interfaces!

interface MyPluginSettings {
	mySetting: string;
}

const DEFAULT_SETTINGS: MyPluginSettings = {
	mySetting: 'default'
}

interface TimeEntry {
	day: string
	text: string
	statedHours: number
	actualHours: number
	valid: boolean
}

export default class MyPlugin extends Plugin {
	settings: MyPluginSettings;

	parseMarkdown(markdownContent: string): TimeEntry[] {
		const tree = unified().use(remarkParse).parse(markdownContent)
		const entries: TimeEntry[] = []
		let currentDay = "Unknown Day"

		const dayRegex = /(\d{2}\s+\w+)/ 
		const timeRegex = /(\d{1,2})h(\d{2})\s*->\s*(\d{1,2})h(\d{2})\s*\(([\d.]+)\s*hours?\)/
		
		visit(tree, 'heading', (neverNode) => {
			const node = neverNode as any
			const headingText = `${node.children[0]?.value}` || ''

			if (node.depth === 1) {
				const dayMatch = headingText.match(dayRegex)

				if (dayMatch) {
					currentDay = dayMatch[1]
				} else {
					entries.push({
						day: currentDay,
						text: `[INVALID DAY] ${headingText}`,
						statedHours: 0,
						actualHours: 0,
						valid: false
					})
				}
			} else if (node.depth === 2) {
				const timeMatch = headingText.match(timeRegex)
				if (timeMatch) {
					// eslint-disable-next-line @typescript-eslint/no-unused-vars
					const [_, startHour, startMin, endHour, endMin, statedHours] = timeMatch
					const baseDate = new Date(2000, 0, 1)
					const startDate = set(baseDate, {hours: parseInt(startHour), minutes: parseInt(startMin), seconds: 0})
					const endDate = set(baseDate, {hours: parseInt(endHour), minutes: parseInt(endMin), seconds: 0})
					const diffMinutes = differenceInMinutes(endDate, startDate)
					const actualHours = parseFloat((diffMinutes/60).toFixed(2))
					const statedHoursNum = parseFloat(statedHours)
					const valid = actualHours === statedHoursNum
					entries.push({
						day: currentDay,
						text: headingText,
						statedHours: statedHoursNum,
						actualHours,
						valid
					})
				} else {
					entries.push({
						day: currentDay,
						text: `[INVALID TIME] ${headingText}`,
						statedHours: 0,
						actualHours: 0,
						valid: false
					})
				}
			}

		})
		
		return entries
	}

	logReport(report: TimeEntry[]){
		console.log('--- Work hours report ---')
		let totalHoursStated = 0
		let totalHoursActual = 0
		let errorCount = 0
		
		report.forEach(entry => {
			const prevHours = totalHoursActual
			totalHoursStated += entry.statedHours
			totalHoursActual += entry.actualHours
			if (entry.valid) {
				console.log(`✅ ${entry.day} | ${entry.text}} | total: ${prevHours} + ${entry.actualHours} = ${totalHoursActual}`)
			} else {
				console.log(`❌ ${entry.day} | ${entry.text} | total: ${prevHours} + ${entry.actualHours} = ${totalHoursActual}`)
				errorCount++
			}
		})

		console.log('--- Summary ---')
		console.log(`Total hours (stated): ${totalHoursStated}`)
		console.log(`Total hours (actual): ${totalHoursActual}`)
		console.log(`Found ${errorCount} errors`)
	}

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: 'parse-work-hours',
			name: 'Parse work hours for current file',
			editorCallback: (editor: Editor, view: MarkdownView) => {
				const fileContent = editor.getDoc().getValue()
				const report = this.parseMarkdown(fileContent)
				this.logReport(report)
			}
		})
		// This creates an icon in the left ribbon.
		const ribbonIconEl = this.addRibbonIcon('dice', 'Sample Plugin', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice!');
		});
		// Perform additional things with the ribbon
		ribbonIconEl.addClass('my-plugin-ribbon-class');

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('Status Bar Text');

		// This adds a simple command that can be triggered anywhere
		this.addCommand({
			id: 'open-sample-modal-simple',
			name: 'Open sample modal (simple)',
			callback: () => {
				new SampleModal(this.app).open();
			}
		});
		// This adds an editor command that can perform some operation on the current editor instance
		this.addCommand({
			id: 'sample-editor-command',
			name: 'Sample editor command',
			editorCallback: (editor: Editor, _view: MarkdownView) => {
				console.log(editor.getSelection());
				editor.replaceSelection('Sample Editor Command');
			}
		});
		// This adds a complex command that can check whether the current state of the app allows execution of the command
		this.addCommand({
			id: 'open-sample-modal-complex',
			name: 'Open sample modal (complex)',
			checkCallback: (checking: boolean) => {
				// Conditions to check
				const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					// If checking is true, we're simply "checking" if the command can be run.
					// If checking is false, then we want to actually perform the operation.
					if (!checking) {
						new SampleModal(this.app).open();
					}

					// This command will only show up in Command Palette when the check function returns true
					return true;
				}
			}
		});

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new SampleSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(document, 'click', (evt: MouseEvent) => {
			console.log('click', evt);
		});

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000));
	}

	onunload() {

	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

class SampleModal extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen() {
		const {contentEl} = this;
		contentEl.setText('Woah!');
	}

	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}

class SampleSettingTab extends PluginSettingTab {
	plugin: MyPlugin;

	constructor(app: App, plugin: MyPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('Setting #1')
			.setDesc('It\'s a secret')
			.addText(text => text
				.setPlaceholder('Enter your secret')
				.setValue(this.plugin.settings.mySetting)
				.onChange(async (value) => {
					this.plugin.settings.mySetting = value;
					await this.plugin.saveSettings();
				}));
	}
}
