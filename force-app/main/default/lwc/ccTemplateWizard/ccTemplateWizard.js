import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import LightningConfirm from 'lightning/confirm';
import getTemplateDetail from '@salesforce/apex/CcTemplateDefinitionController.getTemplateDetail';
import saveTemplate from '@salesforce/apex/CcTemplateDefinitionController.saveTemplate';
import saveBlock from '@salesforce/apex/CcTemplateDefinitionController.saveBlock';
import setBlockStatus from '@salesforce/apex/CcTemplateDefinitionController.setBlockStatus';
import deleteBlock from '@salesforce/apex/CcTemplateDefinitionController.deleteBlock';
import deleteTemplate from '@salesforce/apex/CcTemplateDefinitionController.deleteTemplate';
import validateTemplate from '@salesforce/apex/CcTemplateDefinitionController.validateTemplate';
import activateTemplate from '@salesforce/apex/CcTemplateDefinitionController.activateTemplate';
import getLocales from '@salesforce/apex/MarketingDictionaryManagerController.getLocales';
import { parseJson, buildBlockConfig, newMessageBlock, CONTENT_TYPE_LABELS, clone } from 'c/ccTemplateSchema';
import { renderMessage } from 'c/ccTemplateRenderer';
import { parseTemplate } from 'c/ccTemplateParser';
import { annotateNodes, isUnmarked } from 'c/ccElementMarking';
import { isolateNativeEvents } from 'c/ccEventGuard';

const STEPS = [
    { value: 'basic', label: 'Basics' },
    { value: 'shell', label: 'Template shell' },
    { value: 'blocks', label: 'Content blocks' },
    { value: 'summary', label: 'Summary' }
];
const CLASSIFICATIONS = [
    { label: 'Commercial', value: 'Commercial' },
    { label: 'Transactional', value: 'Transactional' }
];
const MODES = [
    { label: 'Multi-block (marketers add content blocks)', value: 'multi' },
    { label: 'Single-block (the template is the block)', value: 'single' }
];

/** A workspace result always carries `html` and `definition`; anything else is not ours. */
function isWorkspaceResult(detail) {
    return !!detail && typeof detail === 'object' && 'html' in detail && 'definition' in detail;
}

const DROPZONE_HTML = '<div style="border:2px dashed #7f4bc4;background:#f7f3fc;padding:40px 16px;text-align:center;color:#5a3a8a;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;">Content blocks dropzone<br><span style="font-size:12px;">Marketers add content blocks here</span></div>';

function errorMessage(error) {
    return error?.body?.message || error?.message || 'Something went wrong.';
}

export default class CcTemplateWizard extends LightningElement {
    @api channelId;
    @api channelName;
    @api templateId;
    classificationOptions = CLASSIFICATIONS;
    modeOptions = MODES;
    step = 'basic';
    loading = false;
    saving = false;
    status = 'Draft';
    localeOptions = [];
    basics = { slug: '', localeId: null, classification: 'Commercial', templateMode: 'multi', description: '', devices: ['desktop', 'mobile'] };
    previewInteractive = false;
    shell = { html: '', definition: null, errors: [], warnings: [] };
    blocks = [];
    blockDraft = null;
    validation = null;
    previewChoice = 'all';
    inspectKey = null;
    pickedNodes = [];
    shellPickScope = 'areas';
    markOn = false;
    testConfig = null;
    _annotated = { html: null, out: null };
    isLegacy = false;
    messageCount = 0;
    liveMessageCount = 0;

    connectedCallback() {
        isolateNativeEvents(this);
        this.load();
    }

    async load() {
        this.loading = true;
        try {
            const locales = await getLocales();
            this.localeOptions = (locales || [])
                .filter(row => row.Is_Active__c)
                .map(row => ({ label: row.Topic_Description__c ? `${row.Name} · ${row.Topic_Description__c}` : row.Name, value: row.Id }));
            if (this.templateId) {
                await this.loadTemplate(this.templateId);
            } else {
                const fallback = (locales || []).find(row => row.Is_Default__c && row.Is_Active__c);
                this.basics = { ...this.basics, localeId: fallback?.Id || null };
            }
        } catch (error) {
            this.toast('Template could not be loaded', errorMessage(error), 'error');
        } finally {
            this.loading = false;
        }
    }

    async loadTemplate(templateId) {
        const detail = await getTemplateDetail({ templateId });
        this.templateId = detail.id;
        this.status = detail.status;
        this.isLegacy = !detail.isV1;
        this.messageCount = detail.messageCount || 0;
        this.liveMessageCount = detail.liveMessageCount || 0;
        this.basics = {
            slug: detail.slug || '',
            localeId: detail.localeId,
            classification: detail.classification || 'Commercial',
            templateMode: detail.templateMode || 'multi',
            description: detail.description || '',
            mceAssetId: detail.mceAssetId,
            mceAssetPath: detail.mceAssetPath,
            mcnAssetId: detail.mcnAssetId,
            mcnAssetPath: detail.mcnAssetPath,
            devices: ['desktop', 'mobile']
        };
        let shellHtml = detail.shellHtml || '';
        if (!detail.isV1 && shellHtml) {
            shellHtml = parseTemplate(shellHtml, { kind: 'shell', templateMode: detail.templateMode || 'multi' }).html;
        }
        this.shell = {
            html: shellHtml,
            definition: detail.isV1 ? parseJson(detail.definitionJson, null) : null,
            errors: [],
            warnings: []
        };
        this.blocks = (detail.blocks || []).map(block => ({ ...block, definition: parseJson(block.definitionJson, null) }));
        const savedDevices = this.shell.definition?.setup?.devices;
        if (Array.isArray(savedDevices) && savedDevices.length) {
            this.basics = { ...this.basics, devices: savedDevices.filter(item => item === 'desktop' || item === 'mobile') };
        }
    }

    // ─── Steps ───────────────────────────────────────────────────────────────

    get steps() {
        return STEPS.filter(item => item.value !== 'blocks' || this.isMulti);
    }

    /** Same lightning-progress-indicator contract as Campaign Wizard. */
    get wizardSteps() {
        return this.steps.map(step => ({
            ...step,
            progressValue: String(step.value)
        }));
    }

    get wizardCurrentStepValue() {
        return String(this.step);
    }

    get isMulti() {
        return this.basics.templateMode === 'multi';
    }

    get isBasicStep() {
        return this.step === 'basic';
    }

    get isShellStep() {
        return this.step === 'shell';
    }

    get isBlocksStep() {
        return this.step === 'blocks';
    }

    get isSummaryStep() {
        return this.step === 'summary';
    }

    get showBack() {
        return this.step !== 'basic';
    }

    get isLastStep() {
        return this.step === 'summary';
    }

    get isActive() {
        return this.status === 'Active';
    }

    get title() {
        return this.templateId ? `Edit template ${this.basics.slug || ''}`.trim() : `New template for ${this.channelName || 'channel'}`;
    }

    get isEditMode() {
        return !!this.templateId;
    }

    get statusBadgeClass() {
        return `slds-badge${this.isActive ? ' slds-theme_success' : ''}`;
    }

    stepOrder() {
        return this.steps.map(item => item.value);
    }

    basicErrors() {
        const errors = [];
        if (!String(this.basics.slug || '').trim()) errors.push('Template name is required.');
        if (!this.basics.localeId) errors.push('Select a template locale.');
        if (!this.basics.classification) errors.push('Select a send classification.');
        return errors;
    }

    async handleNext() {
        if (this.step === 'basic') {
            const errors = this.basicErrors();
            if (errors.length) {
                this.toast('Complete the basics', errors.join(' '), 'warning');
                return;
            }
        }
        if (this.step === 'shell') {
            if (!this.shell.html) {
                this.toast('Upload the template shell', 'The template needs a shell HTML file.', 'warning');
                return;
            }
            const saved = await this.saveTemplateRecord(false);
            if (!saved) return;
            if (this.shell.errors.length) {
                this.toast('Shell saved with errors', 'Fix the listed errors before activating the template.', 'warning');
            }
        }
        const order = this.stepOrder();
        this.resetInspect();
        this.step = order[Math.min(order.indexOf(this.step) + 1, order.length - 1)];
        if (this.step === 'summary') this.runValidation();
    }

    handleBack() {
        const order = this.stepOrder();
        this.resetInspect();
        this.step = order[Math.max(order.indexOf(this.step) - 1, 0)];
    }

    handleStepClick(event) {
        this._goToStep(event.currentTarget.dataset.step);
    }

    handleWizardStepFocus(event) {
        // Same as Campaign Wizard: path clicks navigate to the focused step.
        const index = parseInt(event.detail?.index, 10);
        const steps = this.steps;
        if (Number.isNaN(index) || index < 0 || index >= steps.length) {
            return;
        }
        this._goToStep(steps[index].value);
    }

    handleWizardStepBlur() {
        // Parity with Campaign Wizard progress-step blur hook (no-op).
    }

    _goToStep(target) {
        if (!target || target === this.step) {
            return;
        }
        if (target !== 'basic' && !this.templateId && target !== 'shell') {
            this.toast('Save the shell first', 'Upload and save the template shell before configuring blocks.', 'info');
            return;
        }
        this.resetInspect();
        this.step = target;
        if (target === 'summary') this.runValidation();
    }

    handleClose() {
        this.dispatchEvent(new CustomEvent('close', { detail: { templateId: this.templateId } }));
    }

    handleContainerClick(event) {
        event.stopPropagation();
    }

    handleBackdropClick() {
        this.handleClose();
    }

    // ─── Step 1 & 2 ──────────────────────────────────────────────────────────

    handleBasic(event) {
        const field = event.target.dataset.field;
        this.basics = { ...this.basics, [field]: event.detail.value };
    }

    get deviceOptions() {
        return [
            { label: 'Desktop', value: 'desktop' },
            { label: 'Mobile', value: 'mobile' }
        ];
    }

    get deviceValue() {
        const list = Array.isArray(this.basics.devices) ? this.basics.devices.filter(item => item === 'desktop' || item === 'mobile') : [];
        return list.length ? list : ['desktop', 'mobile'];
    }

    get deviceLabel() {
        const labels = { desktop: 'Desktop', mobile: 'Mobile' };
        return this.deviceValue.map(item => labels[item]).join(', ');
    }

    handleDevices(event) {
        const next = event.detail.value || [];
        if (!next.length) return;
        this.basics = { ...this.basics, devices: next };
        this.persistDevices();
    }

    persistDevices() {
        if (!this.shell?.definition) return;
        const current = this.shell.definition.setup?.devices || [];
        if (JSON.stringify(current) === JSON.stringify(this.deviceValue)) return;
        const definition = clone(this.shell.definition);
        definition.setup = { ...(definition.setup || {}), devices: this.deviceValue };
        this.shell = { ...this.shell, definition };
    }

    handlePreviewMode(event) {
        const interactive = !!event.detail?.interactive;
        if (interactive) {
            if (this.previewInteractive && this.markOn) return;
            this.previewInteractive = true;
            this.markOn = true;
            return;
        }
        const picksEmpty = !this.pickedNodes || this.pickedNodes.length === 0;
        if (!this.previewInteractive && !this.markOn && picksEmpty) return;
        this.previewInteractive = false;
        this.markOn = false;
        if (!picksEmpty) this.pickedNodes = [];
    }

    get highlightZones() {
        return !this.previewInteractive && (this.isShellStep || (this.isBlocksStep && !!this.blockDraft));
    }

    get modeLocked() {
        return this.isActive || this.blocks.length > 0;
    }

    get shellSource() {
        return { html: this.shell.html, definition: this.shell.definition };
    }

    handleShellChange(event) {
        if (!isWorkspaceResult(event.detail)) return;
        this.noteUpload(event.detail);
        const detail = { ...event.detail };
        const setup = detail.definition?.setup || {};
        if (detail.definition && JSON.stringify(setup.devices || []) !== JSON.stringify(this.deviceValue)) {
            detail.definition = { ...detail.definition, setup: { ...setup, devices: this.deviceValue } };
        }
        this.shell = detail;
    }

    /**
     * Warns before an edit that changes how live messages render. The live count is read again so the
     * number in the warning is current, not the one loaded when the wizard opened.
     */
    async confirmLiveMessageImpact(label) {
        if (!this.templateId) return true;
        try {
            const detail = await getTemplateDetail({ templateId: this.templateId });
            this.liveMessageCount = detail.liveMessageCount || 0;
            this.messageCount = detail.messageCount || 0;
        } catch (error) {
            // Fall back to the count loaded with the wizard.
        }
        const count = this.liveMessageCount;
        if (!count) return true;
        return LightningConfirm.open({
            message: `${count} active message${count === 1 ? ' is' : 's are'} using this template, this update may impact the final message preview rendering. Continue?`,
            label,
            theme: 'warning'
        });
    }

    async saveTemplateRecord(showToast = true) {
        if (!(await this.confirmLiveMessageImpact('Update template'))) return false;
        this.saving = true;
        try {
            const result = await saveTemplate({
                payloadJson: JSON.stringify({
                    id: this.templateId,
                    channelId: this.channelId,
                    ...this.basics,
                    shellHtml: this.shell.html,
                    definitionJson: this.shell.definition ? JSON.stringify(this.shell.definition) : null
                })
            });
            this.templateId = result.id;
            this.isLegacy = false;
            if (showToast) {
                this.toast('Template saved', result.validation?.valid ? 'The template is valid.' : 'Saved as draft with validation issues.', result.validation?.valid ? 'success' : 'warning');
            }
            this.dispatchEvent(new CustomEvent('saved', { detail: { templateId: result.id } }));
            return true;
        } catch (error) {
            this.toast('Template could not be saved', errorMessage(error), 'error');
            return false;
        } finally {
            this.saving = false;
        }
    }

    handleSaveTemplate() {
        this.saveTemplateRecord(true);
    }

    // ─── Step 3: blocks ──────────────────────────────────────────────────────

    get blockRows() {
        return this.blocks.map(block => ({
            ...block,
            typesLabel: (block.contentTypes || []).map(type => CONTENT_TYPE_LABELS[type] || type).join(', ') || 'No content',
            statusClass: `slds-badge${block.status === 'Active' ? ' slds-theme_success' : block.status === 'Ready' ? ' slds-badge_lightest' : ''}`,
            validClass: block.validationStatus === 'Valid' ? 'slds-text-color_success' : 'slds-text-color_error',
            canActivate: block.status !== 'Active' && block.validationStatus === 'Valid',
            canDeactivate: block.status === 'Active',
            canDelete: block.status !== 'Active' && !block.usageCount,
            rowClass: `cc-wizard__block-row${this.blockDraft?.id === block.id ? ' cc-wizard__block-row_selected' : ''}`
        }));
    }

    get hasBlocks() {
        return this.blocks.length > 0;
    }

    get blockSource() {
        return { html: this.blockDraft?.html || '', definition: this.blockDraft?.definition || null };
    }

    get blockDraftTitle() {
        return this.blockDraft?.id ? `Edit block ${this.blockDraft.name}` : 'New content block';
    }

    handleNewBlock() {
        this.resetInspect();
        this.blockDraft = { id: null, name: '', description: '', html: '', definition: null, errors: [], status: 'Draft' };
    }

    handleEditBlock(event) {
        this.resetInspect();
        const block = this.blocks.find(item => item.id === event.currentTarget.dataset.id);
        if (!block) return;
        this.blockDraft = {
            id: block.id,
            name: block.name,
            description: block.description || '',
            html: block.sourceHtml || '',
            definition: block.definition,
            errors: [],
            status: block.status,
            usageCount: block.usageCount,
            order: block.order
        };
    }

    handleBlockField(event) {
        this.blockDraft = { ...this.blockDraft, [event.target.dataset.field]: event.target.value };
    }

    handleBlockSource(event) {
        if (!isWorkspaceResult(event.detail)) return;
        this.noteUpload(event.detail);
        this.blockDraft = { ...this.blockDraft, ...event.detail };
    }

    handleCancelBlock() {
        this.resetInspect();
        this.blockDraft = null;
        this.testConfig = null;
    }

    async handleSaveBlock() {
        const draft = this.blockDraft;
        if (!draft?.name?.trim()) {
            this.toast('Block name is required', 'Give the content block a name.', 'warning');
            return;
        }
        if (!(await this.confirmLiveMessageImpact('Update block'))) return;
        this.saving = true;
        try {
            const result = await saveBlock({
                payloadJson: JSON.stringify({
                    id: draft.id,
                    templateId: this.templateId,
                    name: draft.name,
                    description: draft.description,
                    order: draft.order || this.blocks.length + 1,
                    sourceHtml: draft.html,
                    definitionJson: draft.definition ? JSON.stringify(draft.definition) : null
                })
            });
            this.toast('Block saved', result.validation?.valid ? 'The block is valid.' : 'Saved as draft with validation issues.', result.validation?.valid ? 'success' : 'warning');
            await this.reloadBlocks();
            this.blockDraft = null;
            this.testConfig = null;
        } catch (error) {
            this.toast('Block could not be saved', errorMessage(error), 'error');
        } finally {
            this.saving = false;
        }
    }

    async handleBlockStatus(event) {
        const { id, status } = event.currentTarget.dataset;
        if (!(await this.confirmLiveMessageImpact('Change block status'))) return;
        try {
            await setBlockStatus({ blockId: id, status });
            await this.reloadBlocks();
        } catch (error) {
            this.toast('Block status not changed', errorMessage(error), 'error');
        }
    }

    async handleDeleteBlock(event) {
        const id = event.currentTarget.dataset.id;
        const confirmed = await LightningConfirm.open({ message: 'Delete this content block?', label: 'Delete block', theme: 'error' });
        if (!confirmed) return;
        if (!(await this.confirmLiveMessageImpact('Delete block'))) return;
        try {
            await deleteBlock({ blockId: id });
            if (this.blockDraft?.id === id) this.blockDraft = null;
            await this.reloadBlocks();
        } catch (error) {
            this.toast('Block could not be deleted', errorMessage(error), 'error');
        }
    }

    async reloadBlocks() {
        const detail = await getTemplateDetail({ templateId: this.templateId });
        this.blocks = (detail.blocks || []).map(block => ({ ...block, definition: parseJson(block.definitionJson, null) }));
        this.status = detail.status;
    }

    // ─── Step 4: summary ─────────────────────────────────────────────────────

    async runValidation() {
        if (!this.templateId) return;
        try {
            this.validation = await validateTemplate({ templateId: this.templateId });
        } catch (error) {
            this.validation = { valid: false, errors: [errorMessage(error)], warnings: [] };
        }
    }

    get validationErrors() {
        return (this.validation?.errors || []).map((message, index) => ({ key: `e${index}`, message }));
    }

    get validationWarnings() {
        return (this.validation?.warnings || []).map((message, index) => ({ key: `w${index}`, message }));
    }

    get isValid() {
        return !!this.validation?.valid;
    }

    get activateDisabled() {
        return this.saving || !this.isValid || this.isActive || !this.templateId;
    }

    get hasValidationErrors() {
        return (this.validation?.errors || []).length > 0;
    }

    get hasValidationWarnings() {
        return (this.validation?.warnings || []).length > 0;
    }

    get localeLabel() {
        return this.localeOptions.find(option => option.value === this.basics.localeId)?.label || '';
    }

    get modeLabel() {
        return this.isMulti ? 'Multi-block' : 'Single-block';
    }

    get shellStats() {
        const definition = this.shell.definition;
        if (!definition) return 'No shell parsed.';
        return `${definition.regions.length} region(s), ${definition.sections.length} section(s), ${definition.contentSlots.length} content binding(s)`;
    }

    get previewOptions() {
        const options = [{ label: 'Shell with all blocks', value: 'all' }, { label: 'Shell only', value: 'shell' }];
        this.blocks.forEach(block => options.push({ label: `Shell with ${block.name}`, value: block.id }));
        return options;
    }

    get showPreviewChoice() {
        return this.isMulti && this.isSummaryStep;
    }

    handlePreviewChoice(event) {
        this.previewChoice = event.detail.value;
    }

    get hasShell() {
        return !!this.shell.html && !!this.shell.definition;
    }

    get showSidePreview() {
        return this.hasShell;
    }

    get layoutClass() {
        return `cc-wizard__layout${this.showSidePreview ? ' cc-wizard__layout_split' : ''}`;
    }

    /** Hover/click inspection works while editing bindings: the shell step, or a block opened for editing. */
    get inspectable() {
        return this.hasShell && !this.testActive && this.previewInteractive && (this.isShellStep || (this.isBlocksStep && !!this.blockDraft?.html && !!this.blockDraft?.definition));
    }

    /** "Test bindings" is on in the workspace: the preview shows the values being tried out, without marking aids. */
    get testActive() {
        return !!this.testConfig && (this.isShellStep || (this.isBlocksStep && !!this.blockDraft?.html));
    }

    handleTestChange(event) {
        const detail = event.detail;
        if (!detail || !('config' in detail)) return;
        this.testConfig = detail.config || null;
    }

    get inspectScope() {
        return this.isBlocksStep ? 'blocks' : 'all';
    }

    /** A single-block template can pick any element. Multi-block shells still follow the setup step. */
    get pickScope() {
        if (!this.isMulti) return 'any';
        if (!this.isShellStep && !this.isBlocksStep) return 'any';
        return this.shellPickScope === 'inspect' ? 'any' : this.shellPickScope;
    }

    handleStepChange(event) {
        if (!this.isMulti) {
            this.shellPickScope = 'any';
            this.markOn = true;
            return;
        }
        const scope = event.detail.pickScope || 'any';
        this.shellPickScope = scope;
        this.markOn = scope !== 'inspect';
    }

    handleInspectSelect(event) {
        if (!event.detail || typeof event.detail.key !== 'string') return;
        this.pickedNodes = [];
        this.inspectKey = event.detail.key;
    }

    resetInspect() {
        this.testConfig = null;
        this.inspectKey = null;
        this.pickedNodes = [];
    }

    /** A click in the preview (Shift extends the selection to neighbouring elements via the workspace). */
    handlePreviewPick(event) {
        this.inspectKey = null;
        const { node, extend } = event.detail;
        const workspace = this.template.querySelector('c-cc-binding-workspace');
        if (extend && this.pickedNodes.length && workspace) {
            workspace.extendSelection(node);
            return;
        }
        this.pickedNodes = [node];
    }

    /** The workspace changed the selection (group, children, wrap result, close). */
    handleWorkspacePick(event) {
        this.pickedNodes = event.detail.nodes || [];
        if (this.pickedNodes.length) this.inspectKey = null;
    }

    handleModeChange(event) {
        this.markOn = !!event.detail.mark;
        this.pickedNodes = [];
    }

    /** A raw upload (no markings yet) switches the preview into guided mark mode. */
    noteUpload(detail) {
        if (detail.html && isUnmarked(detail.definition)) this.markOn = true;
    }

    annotated(html) {
        if (this._annotated.html !== html) this._annotated = { html, out: annotateNodes(html) };
        return this._annotated.out;
    }

    get previewHeading() {
        if (this.isBlocksStep && this.blockDraft?.html) return 'Block inside the template shell';
        return this.isMulti ? 'Template preview' : 'Template preview';
    }

    /** Preview follows the step: shell while uploading, the block being edited, or the chosen summary view. */
    get previewRender() {
        if (!this.hasShell) return null;
        const marking = this.inspectable && this.markOn;
        const shell = {
            html: marking && this.isShellStep ? this.annotated(this.shell.html) : this.shell.html,
            definition: this.shell.definition
        };
        const isMulti = this.isMulti;
        const draft = this.blockDraft;
        const testConfig = this.testActive ? this.testConfig : null;
        let blocks = [];
        if (isMulti) {
            if (this.isBlocksStep && draft?.html && draft.definition) {
                blocks = [{ html: marking ? this.annotated(draft.html) : draft.html, definition: draft.definition, record: {}, config: testConfig }];
            } else if (this.isSummaryStep || this.isBlocksStep) {
                const choice = this.isSummaryStep ? this.previewChoice : 'all';
                blocks = this.blocks
                    .filter(block => block.definition && block.sourceHtml && (
                        choice === 'all' ? (this.isSummaryStep ? block.status === 'Active' : true) : choice === block.id
                    ))
                    .map(block => ({ html: block.sourceHtml, definition: block.definition, record: block }));
            }
        }
        return (device, theme) => renderMessage({
            zonePlaceholder: DROPZONE_HTML,
            shell,
            shellContent: this.isShellStep && testConfig
                ? { blockConfig: testConfig }
                : (!isMulti ? { blockConfig: buildBlockConfig(shell.definition) } : null),
            blocks: blocks.map((entry, index) => {
                const block = newMessageBlock(entry.record, entry.definition, index + 1);
                return { html: entry.html, definition: entry.definition, block: entry.config ? { ...block, blockConfig: entry.config } : block };
            }),
            device,
            theme
        });
    }

    // ─── Delete ──────────────────────────────────────────────────────────────

    get canDelete() {
        return !!this.templateId;
    }

    async handleDeleteTemplate() {
        const confirmed = await LightningConfirm.open({
            message: `Delete this template${this.isActive ? ' (it is Active)' : ''} and its content blocks? This cannot be undone.`,
            label: 'Delete template',
            theme: 'error'
        });
        if (!confirmed) return;
        this.saving = true;
        try {
            await deleteTemplate({ templateId: this.templateId });
            this.toast('Template deleted', '', 'success');
            this.templateId = null;
            this.dispatchEvent(new CustomEvent('saved', { detail: { templateId: null } }));
            this.handleClose();
        } catch (error) {
            this.toast('Template could not be deleted', errorMessage(error), 'error');
        } finally {
            this.saving = false;
        }
    }

    async handleActivate() {
        this.saving = true;
        try {
            await activateTemplate({ templateId: this.templateId });
            this.status = 'Active';
            this.toast('Template activated', 'Marketers can now use this template in Copy Center.', 'success');
            this.dispatchEvent(new CustomEvent('saved', { detail: { templateId: this.templateId } }));
        } catch (error) {
            this.toast('Template could not be activated', errorMessage(error), 'error');
        } finally {
            this.saving = false;
        }
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}