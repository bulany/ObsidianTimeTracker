/* eslint-disable @typescript-eslint/no-explicit-any */
import { App, Editor, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { LineErrorInfo, WorkMonth, parseWorkMonth } from 'workmonth'
import { Invoice } from 'invoice'
import { RangeSet } from '@codemirror/state'
import { EditorView, GutterMarker, gutter } from '@codemirror/view'

class InvalidTimeMarker extends GutterMarker {

	info: LineErrorInfo
	plugin: MyPlugin

	constructor(info: LineErrorInfo, plugin: MyPlugin) {
		super()
		this.info = info
		this.plugin = plugin
	}

	toDOM() {
		const marker = document.createElement('div')
		marker.innerHTML = '⚠️'
		marker.style.cursor = 'pointer'
		marker.style.color = 'red'
		marker.title = this.info.tooltip ?? '?'
		marker.addEventListener('click', () => {
			const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView)
			if (!view) return
			if (!view.editor) return
			if (this.info.lineNum == null) return
			if (this.info.insertText == null) return
			const line = view.editor.getLine(this.info.lineNum)
			const lineEnd = line.length
			view.editor.replaceRange(
				`${this.info.insertText}`, 
				{line: this.info.lineNum, ch: lineEnd}
			)
			this.plugin.updateWorkMonth.runNow()
		})
	
		return marker
	}
}

// Remember to rename these classes and interfaces!

interface MyPluginSettings {
	mySetting: string;
}

const DEFAULT_SETTINGS: MyPluginSettings = {
	mySetting: 'default'
}

class TimedFn {
	timeDelay = 1000

	fn = () => {}

	timeoutId: number | NodeJS.Timeout | null = null
	intervalId: number | NodeJS.Timeout | null = null

	clear = () => {
		if (this.timeoutId != null) {
			clearTimeout(this.timeoutId) 
		}
		this.timeoutId = null
		if (this.intervalId != null) {
			clearInterval(this.intervalId) 
		}
		this.intervalId = null
	}

	runLaterOnce = () => {
		this.clear() 
		this.timeoutId = setTimeout(this.fn, this.timeDelay)
	}

	runLaterRegularly = () => { 
		this.clear()
		this.intervalId = setInterval(this.fn, this.timeDelay)
	}

	runNow = () => {
		this.fn()
	}

	runNowRegularly = () => {
		this.runNow()
		this.runLaterRegularly()
	}

	constructor(timeDelay: number, fn = () => {}) {
		this.timeDelay = timeDelay
		this.fn = fn
	}
}

export default class MyPlugin extends Plugin {
	settings: MyPluginSettings
	workMonth = new WorkMonth()

	updateWorkMonth = new TimedFn(500, async () => {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView)
			if (!view) return

			const editor = view.editor
			if (!editor) return

			const fileBasename = view.file?.basename ?? 'unknown'
			const fileContent = editor.getDoc().getValue()
			this.workMonth = parseWorkMonth(fileBasename, fileContent)
			
			// force visual update of decorations and gutter
			const cm = (editor as any).cm as EditorView | undefined
			if (!cm) return
			cm.dispatch({effects: []})

			console.log('workmonth updated', this.workMonth)
			console.log('filecontent', {text: fileContent})
	})

	async onload() {
		await this.loadSettings()

		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => {
				this.updateWorkMonth.runNow()
			})
		)

		this.registerEvent(
			this.app.workspace.on('editor-change', () => {
				console.log('editor change')
				this.updateWorkMonth.runLaterOnce()
			})
		)

		this.updateWorkMonth.runNow()

		const timeValidationGutter = gutter({
			class: 'time-tracker-gutter',
			markers: (view) => {
				const markers: any[] = []
				if (this.workMonth.errors.length > 0) {
					return RangeSet.of(markers)
				}
				this.workMonth.invalidLines.forEach((info: LineErrorInfo) => {
					if (info.lineNum == null) return
					try {
						const line = view.state.doc.line(info.lineNum)
						markers.push(new InvalidTimeMarker(info, this).range(line.from))
					} catch (e) {
						// line doesnt exist anymore
					}
				})

				markers.sort((a, b) => (a.from - b.from ))
				return RangeSet.of(markers)
			}
		})
		this.registerEditorExtension(timeValidationGutter)

		this.addCommand({
			id: 'generate-invoice-from-file',
			name: 'Generate invoice from this file',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				this.updateWorkMonth.runNow()
				const templatePath = 'invoice_template.md' // TODO: get this from settings
				const templateFile = this.app.vault.getAbstractFileByPath(templatePath)
				if (!templateFile || !(templateFile instanceof TFile)) {
						new Notice(`ERROR: "${templatePath}" not found.`);
						throw new Error('Template not found');
				}
				const templateContent = await this.app.vault.read(templateFile)
				const invoice = new Invoice(this.workMonth, templateContent)
				console.log('generated invoice', invoice)
				if (invoice.errors.length == 0) {
					try {
						await this.app.vault.create(invoice.filename, invoice.content)
						new Notice(`Invoice created: ${invoice.filename}`)
					} catch (e) {
						new Notice(`${e}`)
					}
					
				} else {
					invoice.errors.forEach(error => {
						new Notice(`Error: ${error}`)
					})
					new Notice(`Invoice not generated`)
				}
				this.updateWorkMonth.runNow()
			}
		})

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('Status Bar Text');


		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new SampleSettingTab(this.app, this));
	}

	onunload() {
		this.updateWorkMonth.clear()
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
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
