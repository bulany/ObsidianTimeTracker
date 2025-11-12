import { App, Editor, EditorPosition, EditorRange, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import * as CodeMirror from 'codemirror'
import { WorkMonth, parseWorkMonth } from 'workmonth'
import { Invoice } from 'invoice'
import { RangeSet } from '@codemirror/state'
import { GutterMarker, gutter } from '@codemirror/view'


class InvalidTimeMarker extends GutterMarker {

	tooltip = 'init'

	constructor(tooltip: string) {
		super()
		this.tooltip = tooltip
	}

	toDOM() {
		const marker = document.createElement('div')
		marker.innerHTML = '⚠️'
		marker.style.cursor = 'pointer'
		marker.style.color = 'red'
		marker.title = this.tooltip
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

export default class MyPlugin extends Plugin {
	settings: MyPluginSettings
	workMonth = new WorkMonth()

	updateWorkMonth(editor: Editor, view: MarkdownView) {
			const fileBasename = view.file?.basename ?? 'unknown'
			const fileContent = editor.getDoc().getValue()
			this.workMonth = parseWorkMonth(fileBasename, fileContent)
			console.log('workmonth updated', this.workMonth)
	}

	async onload() {
		await this.loadSettings()

		const timeValidationGutter = gutter({
			class: 'time-tracker-gutter',
			markers: (view) => {
				const markers: any[] = []

				this.workMonth.invalidLines.forEach((tooltip, lineNum) => {
					try {
						const line = view.state.doc.line(lineNum)
						markers.push(new InvalidTimeMarker(tooltip).range(line.from))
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
			id: 'insert-day-summary',
			name: 'Insert/update day summary',
			editorCallback: (editor: Editor) => {
				console.log('tbd')
				///this.insertDaySummary(editor)
			}
		})

		this.addCommand({
			id: 'parse-work-hours',
			name: 'Parse work hours for current file',
			editorCallback: (editor: Editor, view: MarkdownView) => {
				this.updateWorkMonth(editor, view)
			}
		})

		this.addCommand({
			id: 'generate-invoice-from-file',
			name: 'Generate invoice from this file',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				this.updateWorkMonth(editor, view)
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
			}
		})

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('Status Bar Text');


		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new SampleSettingTab(this.app, this));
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
