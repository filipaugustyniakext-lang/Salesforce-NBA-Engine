import { LightningElement, api, track } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import LightningConfirm from 'lightning/confirm';
import getCalculations from '@salesforce/apex/OfferCalculationController.getCalculations';
import saveCalculation from '@salesforce/apex/OfferCalculationController.saveCalculation';
import deleteCalculation from '@salesforce/apex/OfferCalculationController.deleteCalculation';
import checkFormula from '@salesforce/apex/OfferCalculationController.checkFormula';
import duplicateCalculation from '@salesforce/apex/OfferCalculationController.duplicateCalculation';
import previewDetails from '@salesforce/apex/OfferCalculationController.previewDetails';

const FORMULA = 'Formula';
const BANDS = 'Formula with Bands';
const VALUE_MAP = 'Value Map';

const TYPE_OPTIONS = [
    { label: 'Formula', value: FORMULA },
    { label: 'Formula with bands', value: BANDS },
    { label: 'Value map', value: VALUE_MAP }
];

const TYPE_HELP = {
    [FORMULA]: 'The formula result is the strength, from 0 to 1. Results below 0 count as 0 and above 1 count as 1. Fits Number, Currency and Percent attributes.',
    [BANDS]: 'The formula result is looked up in the bands below, and the matching band gives the strength. A result above the highest band or below the lowest one uses that outer band. Fits Number, Currency and Percent attributes.',
    [VALUE_MAP]: 'List each value and its strength from 0 to 1. Any Picklist or Checkbox attribute that uses this map scores from this list, and values not listed score 0.'
};

const newKey = () => Math.random().toString(36).slice(2);
// Number inputs drop a comma decimal ("0,3") to an empty value, so the decimal inputs are text and read here.
// Blank -> null. Anything that is not a number -> null, which the server reports on save.
const parseDecimal = raw => {
    if (raw === null || raw === undefined) return null;
    const s = String(raw).trim().replace(',', '.');
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
};

const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const fmt = n => String(+Number(n).toFixed(4));

// New bands are half open: From is included, To is left out. Chained bands (To of one = From of the next) then
// cover every result exactly once.
const emptyBand = () => ({ _key: newKey(), lower: null, upper: null, lowerInclusive: true, upperInclusive: false, score: null });

// "4 <= result <= 7", "result > 500000" ... the rule a band applies, in words an admin can check.
const bandText = b => {
    const lo = isNum(b.lower);
    const hi = isNum(b.upper);
    if (!lo && !hi) return 'any result';
    if (!lo) return `result ${b.upperInclusive ? '≤' : '<'} ${fmt(b.upper)}`;
    if (!hi) return `result ${b.lowerInclusive ? '≥' : '>'} ${fmt(b.lower)}`;
    return `${fmt(b.lower)} ${b.lowerInclusive ? '≤' : '<'} result ${b.upperInclusive ? '≤' : '<'} ${fmt(b.upper)}`;
};

// Finds results that no band covers (gaps) and results two bands both cover (overlaps). Rows with no limits and no
// strength yet are blank rows and are ignored.
const analyseBands = bands => {
    const warnings = [];
    const notes = [];
    const rows = (bands || [])
        .map((b, i) => ({
            n: i + 1,
            lo: isNum(b.lower) ? Number(b.lower) : -Infinity,
            hi: isNum(b.upper) ? Number(b.upper) : Infinity,
            loInc: !!b.lowerInclusive,
            hiInc: !!b.upperInclusive,
            blank: !isNum(b.lower) && !isNum(b.upper) && !isNum(b.score)
        }))
        .filter(r => !r.blank);
    if (!rows.length) return { warnings, notes };
    rows.forEach(r => {
        if (r.lo > r.hi) warnings.push(`Row ${r.n}: From is above To.`);
    });
    const ordered = rows.filter(r => r.lo <= r.hi).sort((a, b) => a.lo - b.lo || (a.loInc === b.loInc ? 0 : a.loInc ? -1 : 1));
    if (!ordered.length) return { warnings, notes };
    let reach = { n: ordered[0].n, hi: ordered[0].hi, hiInc: ordered[0].hiInc };
    for (let i = 1; i < ordered.length; i++) {
        const b = ordered[i];
        if (reach.hi < b.lo) {
            warnings.push(`Gap between rows ${reach.n} and ${b.n}: a result that is ${reach.hiInc ? 'more than' : ''} ${fmt(reach.hi)}${reach.hiInc ? '' : ' or more'} but ${b.loInc ? 'less than' : ''} ${fmt(b.lo)}${b.loInc ? '' : ' or less'} matches no band and scores 0.`.replace(/ {2,}/g, ' '));
        } else if (reach.hi === b.lo) {
            if (reach.hiInc && b.loInc) warnings.push(`Rows ${reach.n} and ${b.n} both include ${fmt(b.lo)}, so the row listed first decides it.`);
            else if (!reach.hiInc && !b.loInc) warnings.push(`Rows ${reach.n} and ${b.n} both leave out ${fmt(b.lo)}, so that exact result matches no band and scores 0.`);
        } else {
            warnings.push(`Rows ${reach.n} and ${b.n} overlap: results from ${fmt(b.lo)} up to ${b.hi < reach.hi ? fmt(b.hi) : fmt(reach.hi)} fit both, so the row listed first decides.`);
        }
        if (b.hi > reach.hi || (b.hi === reach.hi && b.hiInc && !reach.hiInc)) reach = { n: b.n, hi: b.hi, hiInc: b.hiInc };
    }
    const first = ordered[0];
    // Past the outer bands the nearest outer band applies, unless a band is open ended on that side.
    if (Number.isFinite(first.lo)) notes.push(`Results ${first.loInc ? 'below' : 'at or below'} ${fmt(first.lo)} use row ${first.n} (the lowest band).`);
    if (Number.isFinite(reach.hi)) notes.push(`Results ${reach.hiInc ? 'above' : 'at or above'} ${fmt(reach.hi)} use row ${reach.n} (the highest band).`);
    return { warnings, notes };
};
const emptyValueRow = () => ({ _key: newKey(), key: '', score: null });
// The starter formula for a new Formula calculation. A bands calculation starts from {Value} instead.
const SAMPLE_FORMULA = '({Value} - {X}) / ({Y} - {X})';
const emptyDraft = () => ({
    id: null, name: '', description: '', calculationType: FORMULA,
    formula: SAMPLE_FORMULA, isActive: true, bands: [emptyBand()], valueRows: [emptyValueRow()]
});

export default class OfferCalculationManager extends LightningElement {
    @track calculations = [];
    @track isLoading = true;
    @track isModalOpen = false;
    @track draft = emptyDraft();
    @track formulaCheck = null;
    @track previewVars = {};
    @track previewResult = null;
    @track previewDetail = null;
    @track previewError = null;
    @track isSaving = false;
    @track deleteTarget = null;

    typeOptions = TYPE_OPTIONS;
    _checkTimer;

    connectedCallback() {
        this.load();
    }

    @api
    async load() {
        this.isLoading = true;
        try {
            this.calculations = await getCalculations();
            this.dispatchEvent(new CustomEvent('calculationschange', { detail: { calculations: this.calculations } }));
        } catch (e) {
            this._toast('Error', e?.body?.message || 'Failed to load calculations.', 'error');
        } finally {
            this.isLoading = false;
        }
    }

    get hasCalculations() { return this.calculations.length > 0; }
    get isEmpty() { return !this.isLoading && this.calculations.length === 0; }

    get cards() {
        return this.calculations.map(c => ({
            ...c,
            typeLabel: c.calculationType === BANDS ? 'Formula with bands' : c.calculationType === VALUE_MAP ? 'Value map' : 'Formula',
            hasFormula: c.calculationType !== VALUE_MAP && !!c.formula,
            placeholderTokens: (c.placeholders || []).map(p => ({ key: p, text: `{${p}}` })),
            hasPlaceholders: (c.placeholders || []).length > 0,
            bandCount: (c.bands || []).length,
            hasBands: c.calculationType === BANDS,
            isValueMap: c.calculationType === VALUE_MAP,
            valueChips: c.calculationType === VALUE_MAP
                ? (c.bands || []).filter(b => b.key).map((b, i) => ({ key: `v${i}`, text: `${b.key} → ${b.score}` }))
                : [],
            usedByCount: (c.usedBy || []).length,
            usedByText: (c.usedBy || []).join(', '),
            isUsed: (c.usedBy || []).length > 0,
            statusClass: c.isActive ? 'slds-badge oa-badge-active' : 'slds-badge oa-badge-inactive',
            statusLabel: c.isActive ? 'Active' : 'Inactive'
        }));
    }

    get groups() {
        const order = [
            { type: FORMULA, label: 'Formulas' },
            { type: BANDS, label: 'Formulas with bands' },
            { type: VALUE_MAP, label: 'Value maps' }
        ];
        const cards = this.cards;
        return order
            .map(g => {
                const items = cards
                    .filter(c => c.calculationType === g.type)
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(c => ({
                        ...c,
                        usageText: c.isUsed ? `Used by ${c.usedByCount}` : 'Not used',
                        usageClass: c.isUsed ? 'ocm-row__usage' : 'ocm-row__usage ocm-row__usage_none'
                    }));
                return { key: g.type, label: g.label, items, count: items.length };
            })
            .filter(g => g.count > 0);
    }

    // ── Modal ────────────────────────────────────────────────────────────────
    get modalTitle() { return this.draft.id ? `Edit calculation — ${this.draft.name}` : 'New calculation'; }
    get typeHelp() { return TYPE_HELP[this.draft.calculationType]; }
    get isFormulaType() { return this.draft.calculationType !== VALUE_MAP; }
    get isBandsType() { return this.draft.calculationType === BANDS; }
    get isValueMapType() { return this.draft.calculationType === VALUE_MAP; }

    get valueRowViews() {
        return (this.draft.valueRows || []).map((r, i) => {
            const s = r.score === null || r.score === '' || r.score === undefined ? NaN : Number(r.score);
            return {
                ...r,
                index: i,
                scoreClass: isNaN(s) || s < 0 || s > 1 ? 'ocm-band-input ocm-band-input_warn' : 'ocm-band-input',
                keyClass: (r.key || '').trim() ? 'ocm-band-input' : 'ocm-band-input ocm-band-input_warn'
            };
        });
    }
    get draftUsedBy() {
        const c = this.calculations.find(x => x.id === this.draft.id);
        return c && (c.usedBy || []).length ? c.usedBy.join(', ') : '';
    }

    get formulaOk() { return this.formulaCheck && this.formulaCheck.ok; }
    get formulaError() { return this.formulaCheck && !this.formulaCheck.ok ? this.formulaCheck.message : ''; }
    get formulaWarning() { return this.isFormulaType && this.formulaOk && this.formulaCheck.warning ? this.formulaCheck.warning : ''; }
    get formulaPlaceholders() {
        return (this.formulaCheck?.placeholders || []).map(p => ({ key: p, text: `{${p}}` }));
    }
    get formulaUsesValue() { return !!this.formulaCheck?.usesValue; }
    get formulaRequired() { return !this.isBandsType; }
    get formulaHasPlaceholders() { return this.formulaPlaceholders.length > 0; }
    get formulaHelp() {
        return this.isBandsType
            ? 'Optional. The bands are matched on this result, so {Value} bands the value directly.'
            : 'Use + - * / ^, brackets, MIN, MAX, ABS, ROUND, IF(condition, then, else), AND, OR, NOT and comparisons such as <=.';
    }
    get formulaMissesValue() { return this.formulaOk && !this.formulaCheck.usesValue; }

    get bandRows() {
        const hit = this.isBandsType && this.previewDetail ? this.previewDetail.bandIndex : null;
        return (this.draft.bands || []).map((b, i) => {
            const s = b.score === null || b.score === '' || b.score === undefined ? NaN : Number(b.score);
            return {
                ...b,
                index: i,
                lowerOp: b.lowerInclusive ? '≥' : '>',
                upperOp: b.upperInclusive ? '≤' : '<',
                rowClass: hit === i ? 'ocm-band-row ocm-band-row_hit' : 'ocm-band-row',
                scoreClass: isNaN(s) || s < 0 || s > 1 ? 'ocm-band-input ocm-band-input_warn' : 'ocm-band-input'
            };
        });
    }

    get bandAnalysis() { return analyseBands(this.draft.bands); }
    get bandWarnings() { return this.bandAnalysis.warnings.map((text, i) => ({ key: `w${i}`, text })); }
    get hasBandWarnings() { return this.bandAnalysis.warnings.length > 0; }
    get bandNotes() { return this.bandAnalysis.notes.map((text, i) => ({ key: `n${i}`, text })); }
    get hasBandNotes() { return this.bandAnalysis.notes.length > 0; }
    get previewFields() {
        if (!this.formulaOk) return [];
        const names = [...(this.formulaCheck.usesValue ? ['Value'] : []), ...(this.formulaCheck.placeholders || [])];
        return names.map(n => ({ name: n, token: `{${n}}`, value: this.previewVars[n] ?? '' }));
    }
    get hasPreview() { return this.previewFields.length > 0; }
    get previewText() {
        if (this.previewError) return this.previewError;
        if (this.previewResult === null || this.previewResult === undefined) return 'Fill the test values to see the strength.';
        return `Strength ${Number(this.previewResult).toFixed(4)}`;
    }
    get previewNote() {
        const d = this.previewDetail;
        if (!d || this.previewError || d.result === null || d.result === undefined) return '';
        const shown = fmt(d.result);
        if (!this.isBandsType && !this.isValueMapType) {
            if (d.result > 1) return `The formula gives ${shown}, which is above 1, so it is capped and the strength is 1.`;
            if (d.result < 0) return `The formula gives ${shown}, which is below 0, so it is capped and the strength is 0.`;
            return '';
        }
        if (!this.isBandsType) return '';
        if (d.bandIndex === null || d.bandIndex === undefined) {
            return `The formula gives ${shown}, which falls in a gap between bands, so the strength is 0.`;
        }
        const band = (this.draft.bands || [])[d.bandIndex];
        const row = `row ${d.bandIndex + 1}${band ? ` (${bandText(band)})` : ''}`;
        if (d.edge === 'above') return `The formula gives ${shown}, which is above the highest band, so it uses ${row}.`;
        if (d.edge === 'below') return `The formula gives ${shown}, which is below the lowest band, so it uses ${row}.`;
        return `The formula gives ${shown}, which matches ${row}.`;
    }
    get hasPreviewNote() { return !!this.previewNote; }
    get saveDisabled() { return this.isSaving; }
    get activeHint() { return this.draft.isActive ? 'Shown in the attribute picker' : 'Hidden from the attribute picker'; }

    handleNew() {
        this.draft = emptyDraft();
        this.previewVars = {};
        this.previewResult = null;
        this.previewDetail = null;
        this.previewError = null;
        this.isModalOpen = true;
        this._checkNow();
    }

    handleEdit(e) {
        const c = this.calculations.find(x => x.id === e.currentTarget.dataset.id);
        if (!c) return;
        this.draft = {
            id: c.id,
            name: c.name,
            description: c.description || '',
            calculationType: c.calculationType,
            formula: c.formula || '',
            isActive: c.isActive,
            bands: (c.bands || []).some(b => !b.key)
                ? c.bands.filter(b => !b.key).map(b => ({ ...b, _key: newKey() })) : [emptyBand()],
            valueRows: (c.bands || []).some(b => b.key)
                ? c.bands.filter(b => b.key).map(b => ({ _key: newKey(), key: b.key, score: b.score })) : [emptyValueRow()]
        };
        this.previewVars = {};
        this.previewResult = null;
        this.previewDetail = null;
        this.previewError = null;
        this.isModalOpen = true;
        this._checkNow();
    }

    handleClose() { this.isModalOpen = false; }

    async handleDuplicate(e) {
        const id = e.currentTarget.dataset.id;
        try {
            const copyId = await duplicateCalculation({ calculationId: id });
            await this.load();
            const copy = this.calculations.find(c => c.id === copyId);
            this._toast('Duplicated', copy ? `Created ${copy.name}.` : 'Created a copy.', 'success');
        } catch (err) {
            this._toast('Error', err?.body?.message || 'Could not duplicate the calculation.', 'error');
        }
    }

    handleField(e) {
        const field = e.currentTarget.dataset.field;
        const value = field === 'isActive' ? e.detail.checked : (e.detail && e.detail.value !== undefined ? e.detail.value : e.target.value);
        this.draft = { ...this.draft, [field]: value };
        // Switching to bands starts the formula at {Value}, unless the operator already typed their own formula.
        if (field === 'calculationType' && value === BANDS) {
            const f = (this.draft.formula || '').trim();
            if (!f || f === SAMPLE_FORMULA) this.draft = { ...this.draft, formula: '{Value}' };
        }
        if (field === 'formula' || field === 'calculationType') {
            window.clearTimeout(this._checkTimer);
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            this._checkTimer = window.setTimeout(() => this._checkNow(), 300);
        }
    }

    async _checkNow() {
        if (!this.isFormulaType) { this.formulaCheck = null; return; }
        try {
            this.formulaCheck = await checkFormula({ formula: this.draft.formula, calculationType: this.draft.calculationType });
        } catch (e) {
            this.formulaCheck = { ok: false, message: e?.body?.message || 'Could not check the formula.' };
        }
        this._runPreview();
    }

    handleBandField(e) {
        const i = Number(e.currentTarget.dataset.index);
        this._applyBandChange(i, e.currentTarget.dataset.field, parseDecimal(e.target.value));
    }

    // The ≥ / > and ≤ / < buttons include or leave out the edge value.
    handleBandOp(e) {
        const i = Number(e.currentTarget.dataset.index);
        const field = e.currentTarget.dataset.field;
        this._applyBandChange(i, field, !this.draft.bands[i][field]);
    }

    _applyBandChange(i, field, value) {
        const old = this.draft.bands[i];
        const bands = this.draft.bands.map((b, idx) => (idx === i ? { ...b, [field]: value } : b));
        // Keep chained bands joined: when To (or its edge) of this row changes and the next row was joined to it
        // (or has no From yet), the next row follows, so a range is typed once.
        if ((field === 'upper' || field === 'upperInclusive') && i < bands.length - 1 && isNum(bands[i].upper)) {
            const next = bands[i + 1];
            const chained = isNum(old.upper) && isNum(next.lower)
                && Number(next.lower) === Number(old.upper) && !!next.lowerInclusive === !old.upperInclusive;
            if (chained || !isNum(next.lower)) {
                bands[i + 1] = { ...next, lower: Number(bands[i].upper), lowerInclusive: !bands[i].upperInclusive };
            }
        }
        this.draft = { ...this.draft, bands };
        this._runPreview();
    }

    handleAddBand() {
        const bands = this.draft.bands;
        const last = bands[bands.length - 1];
        const band = emptyBand();
        if (last && isNum(last.upper)) {
            band.lower = Number(last.upper);
            band.lowerInclusive = !last.upperInclusive;
        }
        this.draft = { ...this.draft, bands: [...bands, band] };
    }

    handleRemoveBand(e) {
        const i = Number(e.currentTarget.dataset.index);
        this.draft = { ...this.draft, bands: this.draft.bands.filter((b, idx) => idx !== i) };
        this._runPreview();
    }

    handleValueField(e) {
        const i = Number(e.currentTarget.dataset.index);
        const field = e.currentTarget.dataset.field;
        const value = field === 'score' ? parseDecimal(e.target.value) : e.target.value;
        const valueRows = this.draft.valueRows.map((r, idx) => (idx === i ? { ...r, [field]: value } : r));
        this.draft = { ...this.draft, valueRows };
    }

    handleAddValueRow() {
        this.draft = { ...this.draft, valueRows: [...this.draft.valueRows, emptyValueRow()] };
    }

    handleRemoveValueRow(e) {
        const i = Number(e.currentTarget.dataset.index);
        this.draft = { ...this.draft, valueRows: this.draft.valueRows.filter((r, idx) => idx !== i) };
    }

    handleAddYesNo() {
        const have = new Set(this.draft.valueRows.map(r => (r.key || '').trim().toLowerCase()));
        const rows = this.draft.valueRows.filter(r => (r.key || '').trim() || r.score !== null);
        ['Yes', 'No'].forEach(k => { if (!have.has(k.toLowerCase())) rows.push({ _key: newKey(), key: k, score: null }); });
        this.draft = { ...this.draft, valueRows: rows };
    }

    handlePreviewVar(e) {
        const name = e.currentTarget.dataset.name;
        this.previewVars = { ...this.previewVars, [name]: e.detail.value };
        this._runPreview();
    }

    _bandPayload() {
        return (this.draft.bands || []).map(b => ({
            lower: b.lower, upper: b.upper,
            lowerInclusive: !!b.lowerInclusive, upperInclusive: !!b.upperInclusive,
            score: b.score
        }));
    }

    async _runPreview() {
        if (!this.formulaOk) { this.previewResult = null; this.previewDetail = null; this.previewError = null; return; }
        const vars = {};
        for (const f of this.previewFields) {
            const n = parseDecimal(f.value);
            if (n === null) {
                this.previewResult = null;
                this.previewDetail = null;
                this.previewError = null;
                return;
            }
            vars[f.name] = n;
        }
        try {
            const res = await previewDetails({
                calculationType: this.draft.calculationType,
                formula: this.draft.formula,
                bandsJson: JSON.stringify(this._bandPayload()),
                vars
            });
            this.previewResult = res.strength;
            this.previewDetail = res;
            this.previewError = null;
        } catch (e) {
            this.previewResult = null;
            this.previewDetail = null;
            this.previewError = e?.body?.message || 'Could not work out the strength.';
        }
    }

    async handleSave() {
        if (!this.draft.name || !this.draft.name.trim()) {
            this._toast('Validation', 'Give the calculation a name.', 'warning');
            return;
        }
        if (this.isFormulaType && !this.formulaOk) {
            this._toast('Validation', this.formulaError || 'Fix the formula first.', 'warning');
            return;
        }
        if (this.formulaWarning) {
            const proceed = await LightningConfirm.open({
                message: `${this.formulaWarning} Save it anyway?`,
                label: 'Check the formula',
                theme: 'warning'
            });
            if (!proceed) return;
        }
        if (this.isBandsType && this.hasBandWarnings) {
            const proceed = await LightningConfirm.open({
                message: `${this.bandAnalysis.warnings.join(' ')} Save these bands anyway?`,
                label: 'Check the bands',
                theme: 'warning'
            });
            if (!proceed) return;
        }
        this.isSaving = true;
        try {
            const calculation = {
                sobjectType: 'Offer_Attribute_Calculation__c',
                Name: this.draft.name.trim(),
                Description__c: this.draft.description || null,
                Calculation_Type__c: this.draft.calculationType,
                Formula__c: this.isFormulaType ? this.draft.formula : null,
                Is_Active__c: this.draft.isActive
            };
            if (this.draft.id) calculation.Id = this.draft.id;
            let bands = [];
            if (this.isBandsType) bands = this._bandPayload();
            if (this.isValueMapType) {
                bands = (this.draft.valueRows || []).map(r => ({ key: r.key, score: r.score }));
            }
            await saveCalculation({ calculation, bandsJson: JSON.stringify(bands) });
            this._toast('Saved', `${calculation.Name} saved.`, 'success');
            this.isModalOpen = false;
            await this.load();
        } catch (e) {
            this._toast('Cannot save', e?.body?.message || 'Save failed.', 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleAskDelete(e) {
        const c = this.calculations.find(x => x.id === e.currentTarget.dataset.id);
        if (c) this.deleteTarget = c;
    }

    handleCancelDelete() { this.deleteTarget = null; }

    async handleConfirmDelete() {
        const target = this.deleteTarget;
        this.deleteTarget = null;
        if (!target) return;
        try {
            await deleteCalculation({ calculationId: target.id });
            this._toast('Deleted', `${target.name} deleted.`, 'success');
            await this.load();
        } catch (e) {
            this._toast('Cannot delete', e?.body?.message || 'Delete failed.', 'error');
        }
    }

    get deleteName() { return this.deleteTarget ? this.deleteTarget.name : ''; }
    get isDeleteOpen() { return !!this.deleteTarget; }

    _toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
