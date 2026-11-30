import { LightningElement, api } from 'lwc';
import searchDataCloudSources from '@salesforce/apex/CampaignExclusionController.searchDataCloudSources';

const SOURCE_OPTIONS = [
    { label: 'Data360 DMO', shortLabel: 'DMO', value: 'dmo', icon: 'standard:data_model' },
    { label: 'Data360 DLO', shortLabel: 'DLO', value: 'dlo', icon: 'standard:data_lake_objects' }
];
const MIN_SEARCH_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 400;

export default class DataCloudSourcePicker extends LightningElement {
    @api label = 'Data360 source object';
    @api required = false;
    @api disabled = false;
    @api kind = 'dmo';
    @api value = '';
    @api valueLabel = '';

    searchTerm = '';
    options = [];
    isOpen = false;
    isSearching = false;
    searchError = '';
    _searchTimer;
    _searchToken = 0;

    disconnectedCallback() {
        clearTimeout(this._searchTimer);
    }

    get activeKind() { return this.kind === 'dlo' ? 'dlo' : 'dmo'; }
    get kindLabel() { return this.activeKind === 'dlo' ? 'DLOs' : 'DMOs'; }
    get searchLabel() { return `Data360 ${this.kindLabel}`; }
    get searchPlaceholder() { return `Type ${this.activeKind.toUpperCase()} label or API name (min 2 chars)...`; }
    get infoMessage() {
        return `Search Data360 ${this.kindLabel} by label or API name (minimum 2 characters). Columns load as soon as one is selected.`;
    }
    get sourceOptions() {
        return SOURCE_OPTIONS.map(opt => ({
            ...opt,
            btnClass: `dcsp-source-btn${this.activeKind === opt.value ? ' dcsp-source-btn--selected' : ''}`
        }));
    }
    get pickerClass() {
        return `dcsp-picker${this.isOpen ? ' dcsp-picker--open' : ''}`;
    }
    get optionRows() {
        return this.options.map(opt => ({
            ...opt,
            isSelected: opt.apiName === this.value,
            metaLine: opt.label !== opt.apiName ? opt.apiName : ''
        }));
    }
    get showHint() { return this.searchTerm.trim().length < MIN_SEARCH_LENGTH; }
    get hasNoResults() {
        return !this.isSearching && !this.showHint && !this.options.length && !this.searchError;
    }
    get hasValue() { return !!this.value; }
    get selectedLabel() {
        return this.valueLabel && this.valueLabel !== this.value ? `${this.valueLabel} (${this.value})` : this.value;
    }
    get selectedIcon() {
        return SOURCE_OPTIONS.find(o => o.value === this.activeKind).icon;
    }

    handleKindPick(event) {
        const next = event.currentTarget.dataset.value;
        if (!next || next === this.activeKind) return;
        this._resetSearch();
        this._fireChange(next, '', '');
    }

    handleOpen(event) {
        event.stopPropagation();
        this.isOpen = true;
    }

    handleBlur() {
        this.isOpen = false;
    }

    handleDropdownMouseDown(event) {
        event.preventDefault();
    }

    handleSearch(event) {
        event.stopPropagation();
        this.searchTerm = event.target.value || '';
        this.isOpen = true;
        this.searchError = '';
        clearTimeout(this._searchTimer);
        const term = this.searchTerm.trim();
        if (term.length < MIN_SEARCH_LENGTH) {
            this._searchToken += 1;
            this.options = [];
            this.isSearching = false;
            return;
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._searchTimer = setTimeout(() => this._runSearch(term), SEARCH_DEBOUNCE_MS);
    }

    _runSearch(term) {
        const token = ++this._searchToken;
        const kind = this.activeKind;
        this.isSearching = true;
        searchDataCloudSources({ kind, searchTerm: term })
            .then(rows => {
                if (token !== this._searchToken) return;
                this.options = (rows || []).map(r => ({ apiName: r.apiName, label: r.label || r.apiName }));
            })
            .catch(err => {
                if (token !== this._searchToken) return;
                this.options = [];
                this.searchError = err?.body?.message || err?.message || 'Data Cloud search failed.';
            })
            .finally(() => {
                if (token === this._searchToken) this.isSearching = false;
            });
    }

    handleSelect(event) {
        event.stopPropagation();
        const apiName = event.currentTarget.dataset.apiName;
        const picked = this.options.find(o => o.apiName === apiName);
        if (!picked) return;
        this._resetSearch();
        this._fireChange(this.activeKind, picked.apiName, picked.label);
    }

    handleClear() {
        this._fireChange(this.activeKind, '', '');
    }

    _resetSearch() {
        clearTimeout(this._searchTimer);
        this._searchToken += 1;
        this.searchTerm = '';
        this.options = [];
        this.isOpen = false;
        this.isSearching = false;
        this.searchError = '';
    }

    _fireChange(kind, apiName, label) {
        this.dispatchEvent(new CustomEvent('change', {
            detail: { kind, apiName, label }
        }));
    }
}
