import { LightningElement, api, track, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getBlackoutWindows from '@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows';
import saveBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow';
import deleteBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutWindow';
import getChannelDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(iso) {
    if (!iso) return '';
    const [year, month, day] = iso.split('-').map(Number);
    const d = day;
    const suffix = d === 1 || d === 21 || d === 31 ? 'st'
        : d === 2 || d === 22 ? 'nd'
        : d === 3 || d === 23 ? 'rd'
        : 'th';
    return `${MONTHS[month - 1]} ${d}${suffix} ${year}`;
}

function parseChannelList(raw) {
    if (!raw) return [];
    return String(raw).split(';').map(s => s.trim()).filter(Boolean);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_START_TIME = '00:00:00.000';

function pad2(n) {
    return String(n).padStart(2, '0');
}

/** Apex Time may arrive as ms-from-midnight or as HH:mm[:ss[.SSS]]. */
function timeToInputValue(raw) {
    if (raw === null || raw === undefined || raw === '') return '';
    if (typeof raw === 'number') {
        const total = Math.floor(raw / 1000);
        const hh = Math.floor(total / 3600);
        const mm = Math.floor((total % 3600) / 60);
        const ss = total % 60;
        return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}.000`;
    }
    const text = String(raw);
    if (/^\d{2}:\d{2}$/.test(text)) return `${text}:00.000`;
    if (/^\d{2}:\d{2}:\d{2}$/.test(text)) return `${text}.000`;
    return text;
}

function formatTimeLabel(raw) {
    const value = timeToInputValue(raw);
    if (!value) return '';
    const [h, m] = value.split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = ((h + 11) % 12) + 1;
    return `${hour12}:${pad2(m)} ${suffix}`;
}

function parseDays(raw) {
    if (!raw) return [];
    return String(raw).split(';').map(s => s.trim()).filter(Boolean);
}

function scheduleSummary(rec) {
    if (!rec?.Is_Recurring_Annually__c) {
        return formatDate(rec?.Blackout_Date__c) + (rec?.Blackout_End_Date__c ? ` – ${formatDate(rec.Blackout_End_Date__c)}` : '');
    }
    const frequency = rec.Schedule_Frequency__c || (rec.Is_Recurring_Annually__c ? 'Monthly' : '');
    const interval = rec.Schedule_Interval__c || (frequency === 'Monthly' ? 12 : 1);
    const time = formatTimeLabel(rec.Schedule_Start_Time__c);
    const timeBit = time ? ` at ${time}` : '';
    let core = '';
    if (frequency === 'Daily') {
        const days = parseDays(rec.Schedule_Days_Of_Week__c);
        const dayBit = days.length ? ` on ${days.map(d => d.slice(0, 3)).join(', ')}` : '';
        core = interval === 1 ? `Daily${dayBit}` : `Every ${interval} days${dayBit}`;
    } else if (frequency === 'Weekly') {
        const days = parseDays(rec.Schedule_Days_Of_Week__c);
        const dayBit = days.length ? ` on ${days.map(d => d.slice(0, 3)).join(', ')}` : '';
        core = interval === 1 ? `Weekly${dayBit}` : `Every ${interval} weeks${dayBit}`;
    } else if (frequency === 'Monthly') {
        const mode = rec.Schedule_Monthly_Mode__c || 'OnDay';
        const dayPart = mode === 'LastDay'
            ? 'on the last day'
            : `on day ${rec.Schedule_Month_Day__c || (rec.Blackout_Date__c ? Number(rec.Blackout_Date__c.split('-')[2]) : '')}`;
        core = interval === 1 ? `Monthly ${dayPart}` : `Every ${interval} months ${dayPart}`;
    } else {
        // Legacy annually checkbox with no schedule fields yet.
        core = rec.Blackout_Date__c
            ? `Annually on ${MONTHS[Number(rec.Blackout_Date__c.split('-')[1]) - 1]} ${Number(rec.Blackout_Date__c.split('-')[2])}`
            : 'Recurring';
    }
    const end = rec.Schedule_End_Type__c === 'OnDate' && rec.Blackout_End_Date__c
        ? `, until ${formatDate(rec.Blackout_End_Date__c)}`
        : '';
    const start = rec.Blackout_Date__c ? `, from ${formatDate(rec.Blackout_Date__c)}` : '';
    return `${core}${timeBit}${start}${end}`;
}

const EMPTY_BLACKOUT = (recurring = false) => ({
    Name: '',
    Blackout_Date__c: null,
    Blackout_End_Date__c: null,
    Blackout_Type__c: 'Public Holiday',
    Is_Recurring_Annually__c: !!recurring,
    Description__c: '',
    Assigned_Channels__c: '',
    Schedule_Frequency__c: recurring ? 'Weekly' : null,
    Schedule_Interval__c: recurring ? 1 : null,
    Schedule_Start_Time__c: recurring ? DEFAULT_START_TIME : null,
    Schedule_Days_Of_Week__c: recurring ? 'Monday' : null,
    Schedule_Monthly_Mode__c: recurring ? 'OnDay' : null,
    Schedule_Month_Day__c: recurring ? 1 : null,
    Schedule_End_Type__c: recurring ? 'Never' : null
});

export default class MarketingDictionaryBlackoutTab extends LightningElement {

    @track isLoading = false;
    @track isBlackoutModalOpen = false;
    @track isDeleteModalOpen = false;
    @track editBlackout = EMPTY_BLACKOUT();
    @track blackoutSearch = '';
    @track blackoutSortCol = 'Blackout_Date__c';
    @track blackoutSortAsc = true;
    @track channelGroups = [];
    @track selectAllChannels = false;
    @track activeListTab = 'recurring';

    _wiredBlackoutsResult;
    _rawBlackouts = [];
    _channelCatalogue = [];
    _deleteId = null;
    deleteTargetName = '';

    @wire(getBlackoutWindows)
    wiredBlackouts(result) {
        this._wiredBlackoutsResult = result;
        if (result.data) {
            this._rawBlackouts = result.data;
        } else if (result.error) {
            this._showToast('Error', 'Failed to load blockout dates.', 'error');
        }
    }

    @wire(getChannelDictionaryRecords)
    wiredChannels({ data, error }) {
        if (data) {
            this._channelCatalogue = data || [];
            if (this.isBlackoutModalOpen && !this.editBlackout?.Id) {
                this._rebuildChannelGroups(this._allEnabledChannelNames());
            } else if (this.isBlackoutModalOpen && this.editBlackout?.Id) {
                this._rebuildChannelGroups(parseChannelList(this.editBlackout.Assigned_Channels__c));
            } else {
                this._rebuildChannelGroups([]);
            }
        } else if (error) {
            // eslint-disable-next-line no-console
            console.error('Error loading channels for blockout form', error);
        }
    }

    @api
    handleChannelAvailabilityChange(channelId, isActive) {
        const selectedNames = this._selectedChannelNames();
        this._channelCatalogue = this._channelCatalogue.map(channel =>
            channel.Id === channelId ? { ...channel, Is_Active__c: isActive } : channel
        );
        this._rebuildChannelGroups(selectedNames);
    }

    get listTabClass() {
        return {
            recurring: this._listTabClass('recurring'),
            oneTime: this._listTabClass('oneTime')
        };
    }

    get listTabSelected() {
        return {
            recurring: this.activeListTab === 'recurring',
            oneTime: this.activeListTab === 'oneTime'
        };
    }

    _listTabClass(tab) {
        return this.activeListTab === tab
            ? 'slds-tabs_default__item slds-is-active'
            : 'slds-tabs_default__item';
    }

    get recurringCount() {
        return this._rawBlackouts.filter(b => b.Is_Recurring_Annually__c).length;
    }

    get oneTimeCount() {
        return this._rawBlackouts.filter(b => !b.Is_Recurring_Annually__c).length;
    }

    get hasBlackouts() {
        return this.filteredBlackouts.length > 0;
    }

    get emptyListMessage() {
        if (this.blackoutSearch) {
            return `No ${this.activeListTab === 'recurring' ? 'recurring' : 'one-time'} blockout dates match "${this.blackoutSearch}".`;
        }
        return this.activeListTab === 'recurring'
            ? 'No recurring blockout dates defined. Add the first one.'
            : 'No one-time blockout dates defined. Add the first one.';
    }

    get filteredBlackouts() {
        const q = this.blackoutSearch.toLowerCase();
        const recurringOnly = this.activeListTab === 'recurring';
        let list = this._rawBlackouts.filter(b => !!b.Is_Recurring_Annually__c === recurringOnly);

        if (q) {
            list = list.filter(b =>
                (b.Name || '').toLowerCase().includes(q) ||
                (b.Blackout_Date__c || '').toLowerCase().includes(q) ||
                (b.Blackout_Type__c || '').toLowerCase().includes(q) ||
                (b.Assigned_Channels__c || '').toLowerCase().includes(q) ||
                formatDate(b.Blackout_Date__c).toLowerCase().includes(q));
        }

        const col = this.blackoutSortCol;
        const asc = this.blackoutSortAsc ? 1 : -1;
        list = [...list].sort((a, b) => {
            const va = (a[col] || '').toString().toLowerCase();
            const vb = (b[col] || '').toString().toLowerCase();
            return va < vb ? -asc : va > vb ? asc : 0;
        });

        return list.map(b => {
            const channels = parseChannelList(b.Assigned_Channels__c);
            return {
                ...b,
                formattedDate: scheduleSummary(b),
                isRange: !b.Is_Recurring_Annually__c && !!b.Blackout_End_Date__c,
                isRecurring: !!b.Is_Recurring_Annually__c,
                channelLabels: channels,
                channelsSummary: channels.length
                    ? (channels.length <= 3 ? channels.join(', ') : `${channels.slice(0, 3).join(', ')} +${channels.length - 3}`)
                    : '—'
            };
        });
    }

    _formatDateRange(start, end) {
        if (!start) return '';
        if (!end) return formatDate(start);
        return `${formatDate(start)} – ${formatDate(end)}`;
    }

    get blackoutCount() {
        return this._rawBlackouts.length;
    }

    get blackoutCountLabel() {
        const f = this.filteredBlackouts.length;
        const t = this.activeListTab === 'recurring' ? this.recurringCount : this.oneTimeCount;
        const kind = this.activeListTab === 'recurring' ? 'recurring' : 'one-time';
        if (f === t) return `${t} ${kind} date${t !== 1 ? 's' : ''}`;
        return `Showing ${f} of ${t} ${kind} matching "${this.blackoutSearch}"`;
    }

    get blackoutSortIcons() {
        const icon = (col) => {
            if (this.blackoutSortCol !== col) return 'utility:sort';
            return this.blackoutSortAsc ? 'utility:arrowup' : 'utility:arrowdown';
        };
        return {
            date: icon('Blackout_Date__c'),
            name: icon('Name'),
            type: icon('Blackout_Type__c')
        };
    }

    get blackoutTypeOptions() {
        return [
            { label: 'Public Holiday', value: 'Public Holiday' },
            { label: 'Maintenance Window', value: 'Maintenance Window' },
            { label: 'Business Decision', value: 'Business Decision' },
            { label: 'Other', value: 'Other' }
        ];
    }

    get blackoutModalTitle() {
        return this.editBlackout.Id ? 'Edit Blockout' : 'Add Blockout';
    }

    get isEditingRecurring() {
        return !!this.editBlackout?.Is_Recurring_Annually__c;
    }

    get isEditingOneTime() {
        return !this.isEditingRecurring;
    }

    get scheduleFrequency() {
        return this.editBlackout?.Schedule_Frequency__c || 'Weekly';
    }

    get isFrequencyDaily() { return this.scheduleFrequency === 'Daily'; }
    get isFrequencyWeekly() { return this.scheduleFrequency === 'Weekly'; }
    get isFrequencyMonthly() { return this.scheduleFrequency === 'Monthly'; }

    get showScheduledDays() {
        return this.isEditingRecurring && (this.isFrequencyDaily || this.isFrequencyWeekly);
    }

    get showMonthlyOptions() {
        return this.isEditingRecurring && this.isFrequencyMonthly;
    }

    get scheduleIntervalUnit() {
        if (this.isFrequencyDaily) return 'Day(s)';
        if (this.isFrequencyWeekly) return 'Week(s)';
        return 'Month(s)';
    }

    get frequencyButtonClass() {
        const base = 'slds-button slds-button_neutral bo-seg-btn';
        const active = ' slds-button_brand bo-seg-btn_active';
        return {
            daily: base + (this.isFrequencyDaily ? active : ''),
            weekly: base + (this.isFrequencyWeekly ? active : ''),
            monthly: base + (this.isFrequencyMonthly ? active : '')
        };
    }

    get weekdayButtons() {
        const selected = new Set(parseDays(this.editBlackout?.Schedule_Days_Of_Week__c));
        return WEEKDAYS.map(day => ({
            value: day,
            label: day,
            short: day.slice(0, 3),
            selected: selected.has(day),
            buttonClass: selected.has(day)
                ? 'slds-button slds-button_neutral bo-day-btn bo-day-btn_active'
                : 'slds-button slds-button_neutral bo-day-btn'
        }));
    }

    get scheduleStartTime() {
        return timeToInputValue(this.editBlackout?.Schedule_Start_Time__c) || DEFAULT_START_TIME;
    }

    get scheduleEndTypeOptions() {
        return [
            { label: 'Never', value: 'Never' },
            { label: 'On', value: 'OnDate' }
        ];
    }

    get showScheduleEndDate() {
        return this.isEditingRecurring && this.editBlackout?.Schedule_End_Type__c === 'OnDate';
    }

    get monthDayOptions() {
        return Array.from({ length: 31 }, (_, i) => ({ label: String(i + 1), value: String(i + 1) }));
    }

    get monthlyModeOptions() {
        return [
            { label: 'On day', value: 'OnDay' },
            { label: 'On last day', value: 'LastDay' }
        ];
    }

    get scheduleMonthlyMode() {
        return this.editBlackout?.Schedule_Monthly_Mode__c || 'OnDay';
    }

    get monthlyModeOnDay() {
        return this.scheduleMonthlyMode === 'OnDay';
    }

    get monthlyModeLastDay() {
        return this.editBlackout?.Schedule_Monthly_Mode__c === 'LastDay';
    }

    get scheduleMonthDayValue() {
        const day = this.editBlackout?.Schedule_Month_Day__c;
        return day === null || day === undefined ? '1' : String(day);
    }

    get dateColumnLabel() {
        return this.activeListTab === 'recurring' ? 'Schedule' : 'Date';
    }

    get hasChannelCatalogue() {
        return this.channelGroups.length > 0;
    }

    get selectedChannelCount() {
        return this.channelGroups.reduce(
            (n, g) => n + g.items.filter(c => c.active).length, 0
        );
    }

    /** Active dictionary channels — default selection for new blockout dates. */
    _allEnabledChannelNames() {
        return (this._channelCatalogue || [])
            .filter(ch => ch.Is_Active__c !== false)
            .map(ch => ch.Name)
            .filter(name => !!name);
    }

    _rebuildChannelGroups(selectedNames) {
        const selected = new Set(selectedNames || []);
        const groupMap = {};
        (this._channelCatalogue || []).forEach(rec => {
            const type = (rec.Name || 'Other').trim() || 'Other';
            if (!groupMap[type]) {
                groupMap[type] = { type, items: [] };
            }
            const disabled = rec.Is_Active__c === false;
            const isActive = disabled || selected.has(rec.Name);
            groupMap[type].items.push({
                label: rec.Name,
                value: rec.Name,
                icon: rec.Channel_Icon__c || 'utility:connected_apps',
                active: isActive,
                disabled,
                buttonClass: disabled
                    ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                    : (isActive
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-active'
                        : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                iconClass: disabled
                    ? 'channel-icon-inactive'
                    : (isActive ? 'channel-icon-active' : 'channel-icon-inactive'),
                title: disabled
                    ? `${rec.Name} is inactive and must be excluded`
                    : rec.Name
            });
        });
        this.channelGroups = Object.values(groupMap);
        const enabled = this.channelGroups.flatMap(g => g.items).filter(c => !c.disabled);
        this.selectAllChannels = enabled.length > 0 && enabled.every(c => c.active);
    }

    _selectedChannelNames() {
        return this.channelGroups.flatMap(g => g.items.filter(c => c.active).map(c => c.value));
    }

    handleBlackoutSearch(event) {
        this.blackoutSearch = event.target.value;
    }

    handleListTabClick(event) {
        event.preventDefault();
        const next = event.currentTarget.dataset.tab;
        if (next === 'recurring' || next === 'oneTime') {
            this.activeListTab = next;
        }
    }

    handleSortBlackout(event) {
        const col = event.currentTarget.dataset.col;
        if (this.blackoutSortCol === col) {
            this.blackoutSortAsc = !this.blackoutSortAsc;
        } else {
            this.blackoutSortCol = col;
            this.blackoutSortAsc = true;
        }
    }

    handleNewBlackout() {
        const recurring = this.activeListTab === 'recurring';
        this.editBlackout = EMPTY_BLACKOUT(recurring);
        this._rebuildChannelGroups(this._allEnabledChannelNames());
        this.isBlackoutModalOpen = true;
    }

    handleEditBlackout(event) {
        const id = event.currentTarget.dataset.id;
        const rec = this._rawBlackouts.find(b => b.Id === id);
        if (rec) {
            this.editBlackout = this._normalizeEditRecord(rec);
            this._rebuildChannelGroups(parseChannelList(rec.Assigned_Channels__c));
            this.isBlackoutModalOpen = true;
        }
    }

    _normalizeEditRecord(rec) {
        const next = { ...EMPTY_BLACKOUT(!!rec.Is_Recurring_Annually__c), ...rec };
        if (!next.Is_Recurring_Annually__c) {
            return {
                ...next,
                Schedule_Frequency__c: null,
                Schedule_Interval__c: null,
                Schedule_Start_Time__c: null,
                Schedule_Days_Of_Week__c: null,
                Schedule_Monthly_Mode__c: null,
                Schedule_Month_Day__c: null,
                Schedule_End_Type__c: null
            };
        }
        // Legacy annually rows: treat as every 12 months on the start date's day.
        if (!next.Schedule_Frequency__c) {
            next.Schedule_Frequency__c = 'Monthly';
            next.Schedule_Interval__c = 12;
            next.Schedule_Monthly_Mode__c = 'OnDay';
            next.Schedule_Month_Day__c = next.Blackout_Date__c
                ? Number(next.Blackout_Date__c.split('-')[2])
                : 1;
            next.Schedule_Days_Of_Week__c = null;
            next.Schedule_End_Type__c = next.Blackout_End_Date__c ? 'OnDate' : 'Never';
        }
        next.Schedule_Interval__c = next.Schedule_Interval__c || 1;
        next.Schedule_Start_Time__c = timeToInputValue(next.Schedule_Start_Time__c) || DEFAULT_START_TIME;
        next.Schedule_End_Type__c = next.Schedule_End_Type__c || 'Never';
        if (next.Schedule_Frequency__c === 'Monthly') {
            next.Schedule_Monthly_Mode__c = next.Schedule_Monthly_Mode__c || 'OnDay';
            next.Schedule_Month_Day__c = next.Schedule_Month_Day__c
                || (next.Blackout_Date__c ? Number(next.Blackout_Date__c.split('-')[2]) : 1);
        } else if (!next.Schedule_Days_Of_Week__c) {
            next.Schedule_Days_Of_Week__c = 'Monday';
        }
        return next;
    }

    handleFrequencySelect(event) {
        const frequency = event.currentTarget.dataset.frequency;
        const next = {
            ...this.editBlackout,
            Schedule_Frequency__c: frequency,
            Schedule_Interval__c: this.editBlackout.Schedule_Interval__c || 1
        };
        if (frequency === 'Monthly') {
            next.Schedule_Days_Of_Week__c = null;
            next.Schedule_Monthly_Mode__c = next.Schedule_Monthly_Mode__c || 'OnDay';
            next.Schedule_Month_Day__c = next.Schedule_Month_Day__c
                || (next.Blackout_Date__c ? Number(next.Blackout_Date__c.split('-')[2]) : 1);
        } else {
            next.Schedule_Monthly_Mode__c = null;
            next.Schedule_Month_Day__c = null;
            next.Schedule_Days_Of_Week__c = next.Schedule_Days_Of_Week__c || 'Monday';
        }
        this.editBlackout = next;
    }

    handleIntervalStep(event) {
        const delta = Number(event.currentTarget.dataset.delta || 0);
        const current = Number(this.editBlackout.Schedule_Interval__c || 1);
        const next = Math.max(1, current + delta);
        this.editBlackout = { ...this.editBlackout, Schedule_Interval__c: next };
    }

    handleIntervalChange(event) {
        const raw = Number(event.target.value);
        this.editBlackout = {
            ...this.editBlackout,
            Schedule_Interval__c: Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
        };
    }

    handleWeekdayToggle(event) {
        const day = event.currentTarget.dataset.day;
        const selected = new Set(parseDays(this.editBlackout.Schedule_Days_Of_Week__c));
        if (selected.has(day)) selected.delete(day);
        else selected.add(day);
        const ordered = WEEKDAYS.filter(d => selected.has(d));
        this.editBlackout = {
            ...this.editBlackout,
            Schedule_Days_Of_Week__c: ordered.join(';')
        };
    }

    handleMonthlyModeChange(event) {
        const mode = event.detail?.value || event.target.value;
        this.editBlackout = {
            ...this.editBlackout,
            Schedule_Monthly_Mode__c: mode,
            Schedule_Month_Day__c: mode === 'OnDay'
                ? (this.editBlackout.Schedule_Month_Day__c
                    || (this.editBlackout.Blackout_Date__c
                        ? Number(this.editBlackout.Blackout_Date__c.split('-')[2])
                        : 1))
                : null
        };
    }

    handleMonthDayChange(event) {
        this.editBlackout = {
            ...this.editBlackout,
            Schedule_Month_Day__c: Number(event.detail?.value || event.target.value)
        };
    }

    handleBlackoutFieldChange(event) {
        const field = event.target.dataset.field;
        let value = event.target.value || null;
        if (field === 'Schedule_Start_Time__c') {
            value = timeToInputValue(value) || DEFAULT_START_TIME;
        }
        if (field === 'Schedule_End_Type__c' && value === 'Never') {
            this.editBlackout = {
                ...this.editBlackout,
                Schedule_End_Type__c: 'Never',
                Blackout_End_Date__c: null
            };
            return;
        }
        this.editBlackout = { ...this.editBlackout, [field]: value };
    }

    handleBlackoutCheckboxChange(event) {
        const field = event.target.dataset.field;
        this.editBlackout = { ...this.editBlackout, [field]: event.target.checked };
    }

    handleSelectAllChannels(event) {
        const checked = event.target.checked;
        this.selectAllChannels = checked;
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => ({
                ...ch,
                active: ch.disabled ? true : checked,
                buttonClass: ch.disabled
                    ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                    : (checked
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-active'
                        : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                iconClass: !ch.disabled && checked ? 'channel-icon-active' : 'channel-icon-inactive'
            }))
        }));
    }

    handleChannelTileToggle(event) {
        const value = event.currentTarget.dataset.value;
        const selected = this.channelGroups
            .flatMap(group => group.items)
            .find(channel => channel.value === value);
        if (!selected || selected.disabled) return;
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => {
                if (ch.value !== value) return ch;
                const active = !ch.active;
                return {
                    ...ch,
                    active,
                    buttonClass: active
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-active'
                        : 'slds-button slds-button_neutral channel-btn channel-btn-inactive',
                    iconClass: active ? 'channel-icon-active' : 'channel-icon-inactive'
                };
            })
        }));
        const enabled = this.channelGroups.flatMap(g => g.items).filter(c => !c.disabled);
        this.selectAllChannels = enabled.length > 0 && enabled.every(c => c.active);
    }

    closeBlackoutModal() {
        this.isBlackoutModalOpen = false;
    }

    async handleSaveBlackout() {
        if (!this.editBlackout.Name || !this.editBlackout.Blackout_Date__c) {
            this._showToast('Validation', 'Name and Start Date are required.', 'warning');
            return;
        }
        if (this.isEditingRecurring) {
            if (!this.editBlackout.Schedule_Start_Time__c) {
                this._showToast('Validation', 'Start Time is required.', 'warning');
                return;
            }
            if ((this.isFrequencyDaily || this.isFrequencyWeekly)
                && !parseDays(this.editBlackout.Schedule_Days_Of_Week__c).length) {
                this._showToast('Validation', 'Select at least one scheduled day.', 'warning');
                return;
            }
            if (this.editBlackout.Schedule_End_Type__c === 'OnDate' && !this.editBlackout.Blackout_End_Date__c) {
                this._showToast('Validation', 'End date is required when End is On.', 'warning');
                return;
            }
        } else if (this.editBlackout.Blackout_End_Date__c &&
            this.editBlackout.Blackout_End_Date__c < this.editBlackout.Blackout_Date__c) {
            this._showToast('Validation', 'End Date must be on or after Start Date.', 'warning');
            return;
        }
        const channels = this._selectedChannelNames();
        if (!channels.length) {
            this._showToast('Validation', 'Select at least one channel for this blockout date.', 'warning');
            return;
        }
        this.isLoading = true;
        try {
            const record = {
                ...this.editBlackout,
                Assigned_Channels__c: channels.join(';'),
                Schedule_Start_Time__c: this.isEditingRecurring
                    ? timeToInputValue(this.editBlackout.Schedule_Start_Time__c) || DEFAULT_START_TIME
                    : null
            };
            await saveBlackoutWindow({ record });
            this.activeListTab = record.Is_Recurring_Annually__c ? 'recurring' : 'oneTime';
            this._showToast('Success', 'Blockout saved.', 'success');
            this.isBlackoutModalOpen = false;
            await refreshApex(this._wiredBlackoutsResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || 'Save failed.', 'error');
        } finally {
            this.isLoading = false;
        }
    }

    handleDeleteBlackout(event) {
        this._deleteId = event.currentTarget.dataset.id;
        this.deleteTargetName = event.currentTarget.dataset.name;
        this.isDeleteModalOpen = true;
    }

    closeDeleteModal() {
        this.isDeleteModalOpen = false;
    }

    async handleConfirmDelete() {
        this.isLoading = true;
        this.isDeleteModalOpen = false;
        try {
            await deleteBlackoutWindow({ recordId: this._deleteId });
            this._showToast('Success', 'Blockout deleted.', 'success');
            await refreshApex(this._wiredBlackoutsResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || 'Delete failed.', 'error');
        } finally {
            this.isLoading = false;
        }
    }

    _showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}