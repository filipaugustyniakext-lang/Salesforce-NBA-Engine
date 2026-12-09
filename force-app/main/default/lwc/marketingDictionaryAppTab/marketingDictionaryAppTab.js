import { LightningElement, track, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import saveIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget';
import deleteIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget';
import saveBannerIntentsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk';
import deleteBannerIntent from '@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent';
import { isBannerChannel } from 'c/marketingDictionaryState';

let _key = 0;
const newKey = () => String(++_key);
const newITRow = (i) => ({ key: newKey(), name: '', label: `Target ${i}` });
const newIntentRow = () => ({ key: newKey(), intentValue: '', intentTargetId: '' });

export default class MarketingDictionaryAppTab extends LightningElement {
    @track activeSubTab = 'intents';
    @track selectedTargetId = null;
    @track intentSearch = '';
    @track intentSortCol = 'Name';
    @track intentSortAsc = true;
    @track isLoading = true;
    @track isSaving = false;

    @track isIntentTargetModalOpen = false;
    @track isEditTargetModalOpen = false;
    @track isIntentModalOpen = false;
    @track isDeleteModalOpen = false;

    @track intentTargetRows = [newITRow(1)];
    @track editTarget = { Id: null, Name: '' };
    @track intentRows = [newIntentRow()];
    @track _intentPasteText = '';
    @track _intentPasteTargetId = '';

    @track _showTabScrollPrev = false;
    @track _showTabScrollNext = false;

    _wiredResult;
    _rawChannels = [];
    _hostChannelId = null;
    _intentMode = 'add';
    _pendingDeleteId = null;
    _pendingDeleteName = '';
    _pendingDeleteType = '';
    _tabNavScrollEl;

    @wire(getChannelRecords)
    wiredChannels(result) {
        this._wiredResult = result;
        this.isLoading = false;
        if (result.data) {
            this._rawChannels = result.data;
            this._hostChannelId = this._resolveHostChannelId();
            this._ensureSelectedTarget();
        } else if (result.error) {
            this._showToast('Error', 'Failed to load app intents.', 'error');
        }
    }

    _resolveHostChannelId() {
        const banner = (this._rawChannels || []).find(ch => isBannerChannel(ch));
        if (banner) return banner.Id;
        const withTargets = (this._rawChannels || []).find(ch =>
            (ch.Channel_Banner_Intent_Targets__r || []).length
            || (ch.Channel_Banner_Intents__r || []).length
        );
        return withTargets?.Id || this._rawChannels?.[0]?.Id || null;
    }

    get hasHostChannel() {
        return !!this._hostChannelId;
    }

    get hostMissingMessage() {
        return 'Create a Banner channel first so Intent Targets and Intents have a parent channel record.';
    }

    get isTab() {
        return { intents: this.activeSubTab === 'intents' };
    }

    get vtabClass() {
        const base = 'vtab-item';
        const active = `${base} vtab-item_active`;
        return { intents: this.activeSubTab === 'intents' ? active : base };
    }

    get vtabSelected() {
        return { intents: this.activeSubTab === 'intents' };
    }

    handleSubTabClick(event) {
        this.activeSubTab = event.currentTarget.dataset.tab;
    }

    get allTargets() {
        const map = new Map();
        (this._rawChannels || []).forEach(ch => {
            (ch.Channel_Banner_Intent_Targets__r || []).forEach(t => {
                if (!map.has(t.Id)) {
                    map.set(t.Id, { ...t, Channel__c: ch.Id });
                }
            });
        });
        return [...map.values()].sort((a, b) => String(a.Name || '').localeCompare(String(b.Name || '')));
    }

    get allIntents() {
        const list = [];
        (this._rawChannels || []).forEach(ch => {
            (ch.Channel_Banner_Intents__r || []).forEach(intent => {
                list.push({
                    ...intent,
                    Channel__c: ch.Id,
                    intentTargetName: intent.Intent_Target__r?.Name || '—'
                });
            });
        });
        return list;
    }

    get selectedTarget() {
        return this.allTargets.find(t => t.Id === this.selectedTargetId) || null;
    }

    get hasSelectedTarget() {
        return !!this.selectedTarget;
    }

    get targetTabs() {
        const counts = {};
        this.allIntents.forEach(i => {
            const tid = i.Intent_Target__c;
            if (tid) counts[tid] = (counts[tid] || 0) + 1;
        });
        return this.allTargets.map(t => {
            const selected = t.Id === this.selectedTargetId;
            return {
                id: t.Id,
                name: t.Name,
                count: counts[t.Id] || 0,
                selected,
                itemClass: `target-tab-nav__item${selected ? ' target-tab-nav__item_active' : ''}`,
                navClass: `target-tab-nav__btn${selected ? ' target-tab-nav__btn_active' : ''}`
            };
        });
    }

    get targetMenuItems() {
        return this.targetTabs.map(tab => ({
            value: tab.id,
            label: `${tab.name} (${tab.count})`,
            checked: tab.selected
        }));
    }

    get showTabScrollPrev() {
        return this._showTabScrollPrev;
    }

    get showTabScrollNext() {
        return this._showTabScrollNext;
    }

    renderedCallback() {
        const scrollEl = this.template.querySelector('.target-tab-nav__scroll');
        if (scrollEl !== this._tabNavScrollEl) {
            this._tabNavScrollEl = scrollEl;
        }
        if (scrollEl) {
            this._updateTabNavOverflow();
        }
    }

    _updateTabNavOverflow() {
        const el = this._tabNavScrollEl;
        if (!el) {
            this._showTabScrollPrev = false;
            this._showTabScrollNext = false;
            return;
        }
        const { scrollLeft, scrollWidth, clientWidth } = el;
        const overflow = scrollWidth > clientWidth + 2;
        this._showTabScrollPrev = overflow && scrollLeft > 2;
        this._showTabScrollNext = overflow && scrollLeft + clientWidth < scrollWidth - 2;
    }

    _scrollSelectedTargetIntoView() {
        const el = this._tabNavScrollEl;
        if (!el || !this.selectedTargetId) return;
        const btn = el.querySelector(`.target-tab-nav__btn[data-id="${this.selectedTargetId}"]`);
        if (btn && typeof btn.scrollIntoView === 'function') {
            btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        requestAnimationFrame(() => this._updateTabNavOverflow());
    }

    _ensureSelectedTarget() {
        const targets = this.allTargets;
        if (!targets.length) {
            if (this.selectedTargetId) this.selectedTargetId = null;
            return;
        }
        if (!targets.some(t => t.Id === this.selectedTargetId)) {
            this.selectedTargetId = targets[0].Id;
        }
    }

    get filteredIntents() {
        const q = (this.intentSearch || '').toLowerCase();
        let list = this.allIntents.filter(i =>
            !this.selectedTargetId || i.Intent_Target__c === this.selectedTargetId
        );
        if (q) {
            list = list.filter(i =>
                (i.Name || '').toLowerCase().includes(q)
                || (i.intentTargetName || '').toLowerCase().includes(q)
            );
        }
        const col = this.intentSortCol;
        const asc = this.intentSortAsc;
        list = [...list].sort((a, b) => {
            const av = col === 'Intent_Target__r.Name'
                ? (a.intentTargetName || '').toLowerCase()
                : (a.Name || '').toLowerCase();
            const bv = col === 'Intent_Target__r.Name'
                ? (b.intentTargetName || '').toLowerCase()
                : (b.Name || '').toLowerCase();
            if (av < bv) return asc ? -1 : 1;
            if (av > bv) return asc ? 1 : -1;
            return 0;
        });
        return list;
    }

    get hasIntents() {
        return this.filteredIntents.length > 0;
    }

    get intentCountInTarget() {
        return this.filteredIntents.length;
    }

    get intentCountLabel() {
        const shown = this.filteredIntents.length;
        const total = this.selectedTargetId
            ? this.allIntents.filter(i => i.Intent_Target__c === this.selectedTargetId).length
            : this.allIntents.length;
        const search = (this.intentSearch || '').trim();
        if (search && shown < total) return `Showing ${shown} of ${total} intents matching "${search}"`;
        return `${shown} intent${shown !== 1 ? 's' : ''}`;
    }

    get emptyIntentsMessage() {
        if (!this.hasHostChannel) return this.hostMissingMessage;
        if (!this.allTargets.length) {
            return 'No intent targets yet. Use + to create a target, then add intents.';
        }
        return 'No intents in this target yet.';
    }

    get intentSortIconValue() {
        return this.intentSortCol === 'Name'
            ? (this.intentSortAsc ? 'utility:arrowup' : 'utility:arrowdown')
            : 'utility:sort';
    }

    get targetOptions() {
        return this.allTargets.map(t => ({ label: t.Name, value: t.Id }));
    }

    get intentTargetSaveLabel() {
        const n = this.intentTargetRows.filter(r => r.name.trim()).length;
        return n > 1 ? `Save ${n} Targets` : 'Save Target';
    }

    get isSingleIntentTargetRow() {
        return this.intentTargetRows.length === 1;
    }

    get intentModalTitle() {
        return this._intentMode === 'editAll' ? 'Edit Intents' : 'Add Intents';
    }

    get isAddIntentMode() {
        return this._intentMode === 'add';
    }

    get isSingleIntentRow() {
        return this.intentRows.length === 1;
    }

    get intentSaveLabel() {
        if (this._intentMode === 'add') {
            const lines = (this._intentPasteText || '').split('\n').filter(l => l.trim()).length;
            return lines > 1 ? `Save ${lines} Intents` : 'Save Intent';
        }
        const n = this.intentRows.filter(r => r.intentValue.trim()).length;
        return n > 1 ? `Save ${n} Intents` : 'Save Intent';
    }

    get intentPasteText() { return this._intentPasteText || ''; }
    get intentPasteTargetId() { return this._intentPasteTargetId || ''; }
    get pendingDeleteName() { return this._pendingDeleteName; }
    get deleteConfirmMessage() {
        if (this._pendingDeleteType === 'intentTarget') {
            return `Delete intent target "${this._pendingDeleteName}"? Intents mapped to it will lose their target link.`;
        }
        return `Delete intent "${this._pendingDeleteName}"?`;
    }

    handleTargetTabClick(event) {
        event.preventDefault();
        const id = event.currentTarget.dataset.id;
        if (id) {
            this.selectedTargetId = id;
            this._scrollSelectedTargetIntoView();
        }
    }

    handleTargetMenuSelect(event) {
        const id = event.detail.value;
        if (id) {
            this.selectedTargetId = id;
            this._scrollSelectedTargetIntoView();
        }
    }

    handleTabNavScroll() {
        this._updateTabNavOverflow();
    }

    handleTabNavScrollPrev() {
        this._tabNavScrollEl?.scrollBy({ left: -160, behavior: 'smooth' });
    }

    handleTabNavScrollNext() {
        this._tabNavScrollEl?.scrollBy({ left: 160, behavior: 'smooth' });
    }

    handleIntentSearch(event) {
        this.intentSearch = event.target.value;
    }

    handleIntentSort(event) {
        const col = event.currentTarget.dataset.col;
        if (!col) return;
        if (this.intentSortCol === col) {
            this.intentSortAsc = !this.intentSortAsc;
        } else {
            this.intentSortCol = col;
            this.intentSortAsc = true;
        }
    }

    handleNewTarget(event) {
        if (event) event.preventDefault();
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.intentTargetRows = [newITRow(1)];
        this.isIntentTargetModalOpen = true;
    }

    handleEditTarget() {
        if (!this.selectedTarget) return;
        this.editTarget = { Id: this.selectedTarget.Id, Name: this.selectedTarget.Name || '' };
        this.isEditTargetModalOpen = true;
    }

    handleEditTargetNameChange(event) {
        this.editTarget = { ...this.editTarget, Name: event.detail.value };
    }

    closeEditTargetModal() {
        this.isEditTargetModalOpen = false;
    }

    async handleSaveEditTarget() {
        if (!this.editTarget.Name?.trim()) {
            this._showToast('Validation', 'Target name is required.', 'warning');
            return;
        }
        this.isSaving = true;
        try {
            await saveIntentTarget({
                intentTargetJson: JSON.stringify({
                    Id: this.editTarget.Id,
                    Name: this.editTarget.Name.trim(),
                    Channel__c: this.selectedTarget.Channel__c || this._hostChannelId
                })
            });
            this._showToast('Success', 'Intent target saved', 'success');
            this.isEditTargetModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleIntentTargetRowChange(event) {
        const key = event.currentTarget.dataset.key;
        this.intentTargetRows = this.intentTargetRows.map(r =>
            r.key === key ? { ...r, name: event.detail.value } : r
        );
    }

    handleAddIntentTargetRow() {
        this.intentTargetRows = [...this.intentTargetRows, newITRow(this.intentTargetRows.length + 1)];
    }

    handleRemoveIntentTargetRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentTargetRows.length === 1) return;
        this.intentTargetRows = this.intentTargetRows
            .filter(r => r.key !== key)
            .map((r, i) => ({ ...r, label: `Target ${i + 1}` }));
    }

    async handleSaveIntentTargets() {
        const filled = this.intentTargetRows.filter(r => r.name.trim());
        if (!filled.length) {
            this._showToast('Validation', 'Enter at least one intent target name', 'error');
            return;
        }
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            let lastName = '';
            for (const row of filled) {
                lastName = row.name.trim();
                await saveIntentTarget({
                    intentTargetJson: JSON.stringify({
                        Name: lastName,
                        Channel__c: this._hostChannelId
                    })
                });
            }
            this._showToast(
                'Success',
                `${filled.length === 1 ? 'Intent target' : `${filled.length} intent targets`} saved`,
                'success'
            );
            this.isIntentTargetModalOpen = false;
            await refreshApex(this._wiredResult);
            const created = this.allTargets.find(t => t.Name === lastName);
            if (created) this.selectedTargetId = created.Id;
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseIntentTargetModal() {
        this.isIntentTargetModalOpen = false;
    }

    handleDeleteTarget() {
        if (!this.selectedTarget) return;
        this._pendingDeleteId = this.selectedTarget.Id;
        this._pendingDeleteName = this.selectedTarget.Name || 'this intent target';
        this._pendingDeleteType = 'intentTarget';
        this.isDeleteModalOpen = true;
    }

    handleNewIntent() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this._intentMode = 'add';
        this._intentPasteText = '';
        this._intentPasteTargetId = this.selectedTargetId || '';
        this.isIntentModalOpen = true;
    }

    handleEditAllIntents() {
        this._intentMode = 'editAll';
        const intents = this.filteredIntents;
        this.intentRows = intents.map(i => ({
            key: newKey(),
            id: i.Id,
            intentValue: i.Name || '',
            intentTargetId: i.Intent_Target__c || ''
        }));
        if (!this.intentRows.length) this.intentRows = [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleEditIntent(event) {
        const intentId = event.currentTarget.dataset.intentid;
        const found = this.allIntents.find(i => i.Id === intentId);
        this._intentMode = 'editAll';
        this.intentRows = found
            ? [{
                key: newKey(),
                id: found.Id,
                intentValue: found.Name || '',
                intentTargetId: found.Intent_Target__c || ''
            }]
            : [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleIntentPasteTextChange(event) { this._intentPasteText = event.detail.value; }
    handleIntentPasteTargetChange(event) { this._intentPasteTargetId = event.detail.value; }

    handleIntentRowChange(event) {
        const key = event.currentTarget.dataset.key;
        const rowField = event.currentTarget.dataset.rowfield;
        this.intentRows = this.intentRows.map(r =>
            r.key === key ? { ...r, [rowField]: event.detail.value } : r
        );
    }

    handleAddIntentRow() {
        this.intentRows = [...this.intentRows, newIntentRow()];
    }

    handleRemoveIntentRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentRows.length === 1) return;
        this.intentRows = this.intentRows.filter(r => r.key !== key);
    }

    async handleSaveIntents() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            if (this._intentMode === 'add') {
                const lines = (this._intentPasteText || '').split('\n').map(l => l.trim()).filter(Boolean);
                if (!lines.length) {
                    this._showToast('Validation', 'Enter at least one intent value', 'error');
                    this.isSaving = false;
                    return;
                }
                const targetId = this._intentPasteTargetId || this.selectedTargetId || null;
                const channelId = this.selectedTarget?.Channel__c || this._hostChannelId;
                const records = lines.map(val => ({
                    Name: val,
                    Intent_Target__c: targetId,
                    Channel__c: channelId
                }));
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${lines.length === 1 ? 'Intent' : `${lines.length} intents`} saved`,
                    'success'
                );
            } else {
                const filled = this.intentRows.filter(r => r.intentValue.trim());
                if (!filled.length) {
                    this._showToast('Validation', 'Enter at least one intent value', 'error');
                    this.isSaving = false;
                    return;
                }
                const records = filled.map(r => {
                    const existing = r.id ? this.allIntents.find(i => i.Id === r.id) : null;
                    return {
                        ...(r.id ? { Id: r.id } : {}),
                        Name: r.intentValue.trim(),
                        Intent_Target__c: r.intentTargetId || null,
                        Channel__c: existing?.Channel__c || this.selectedTarget?.Channel__c || this._hostChannelId
                    };
                });
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${filled.length === 1 ? 'Intent' : `${filled.length} intents`} saved`,
                    'success'
                );
            }
            this.isIntentModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseIntentModal() {
        this.isIntentModalOpen = false;
    }

    handleDeleteIntent(event) {
        this._pendingDeleteId = event.currentTarget.dataset.intentid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this intent';
        this._pendingDeleteType = 'intent';
        this.isDeleteModalOpen = true;
    }

    handleCancelDelete() {
        this._pendingDeleteId = null;
        this._pendingDeleteName = '';
        this._pendingDeleteType = '';
        this.isDeleteModalOpen = false;
    }

    async handleConfirmDelete() {
        const id = this._pendingDeleteId;
        const type = this._pendingDeleteType;
        this.isDeleteModalOpen = false;
        this._pendingDeleteId = null;
        this._pendingDeleteName = '';
        this._pendingDeleteType = '';
        try {
            if (type === 'intentTarget') {
                await deleteIntentTarget({ recordId: id });
                this._showToast('Success', 'Intent target deleted', 'success');
            } else {
                await deleteBannerIntent({ recordId: id });
                this._showToast('Success', 'Intent deleted', 'success');
            }
            await refreshApex(this._wiredResult);
            this._ensureSelectedTarget();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message || 'Delete failed.', 'error');
        }
    }

    _showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
