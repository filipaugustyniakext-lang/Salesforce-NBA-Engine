import { createElement } from 'lwc';
import MarketingDictionaryBlackoutTab from 'c/marketingDictionaryBlackoutTab';
import getBlackoutWindows from '@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows';
import saveBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow';
import getChannelDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutWindow', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
};
const all = (element, selector) => Array.from(element.shadowRoot.querySelectorAll(selector));
const q = (element, selector) => element.shadowRoot.querySelector(selector);

const records = [
    {
        Id: '1', Name: 'New Year', Blackout_Date__c: '2026-01-01', Blackout_End_Date__c: null,
        Blackout_Type__c: 'Public Holiday', Is_Recurring_Annually__c: true,
        Description__c: 'Holiday', Assigned_Channels__c: 'Email'
    },
    {
        Id: '2', Name: 'Maintenance', Blackout_Date__c: '2026-03-15', Blackout_End_Date__c: '2026-03-16',
        Blackout_Type__c: 'Maintenance Window', Is_Recurring_Annually__c: false,
        Description__c: 'Once', Assigned_Channels__c: 'Email;Push'
    }
];

async function mount(data = records) {
    const element = createElement('c-marketing-dictionary-blackout-tab', { is: MarketingDictionaryBlackoutTab });
    document.body.appendChild(element);
    getBlackoutWindows.emit(data);
    getChannelDictionaryRecords.emit([{ Id: 'c1', Name: 'Email', Is_Active__c: true, Channel_Icon__c: 'utility:email' }]);
    await flush();
    return element;
}

describe('c-marketing-dictionary-blackout-tab', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('uses Blockout Windows labelling on the main tab content', async () => {
        const element = await mount();
        expect(q(element, 'h2').textContent).toContain('Blockout Windows');
        expect(all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date')).toBeTruthy();
    });

    it('shows Recurring and One-Time tabs with counts, Recurring first', async () => {
        const element = await mount();
        const tabs = all(element, 'a[role="tab"]');
        expect(tabs.map(tab => tab.textContent.replace(/\s+/g, '').trim())).toEqual([
            'Recurring1',
            'One-Time1'
        ]);
        expect(tabs[0].getAttribute('aria-selected')).toBe('true');
        expect(element.shadowRoot.textContent).toContain('New Year');
        expect(element.shadowRoot.textContent).not.toContain('Maintenance');
        expect(all(element, 'th').map(th => th.textContent.trim()).join(' ')).not.toContain('Recurring');
    });

    it('switches to One-Time and shows only non-recurring rows', async () => {
        const element = await mount();
        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        expect(element.shadowRoot.textContent).toContain('Maintenance');
        expect(element.shadowRoot.textContent).not.toContain('New Year');
        expect(q(element, 'p.slds-text-body_small.slds-text-color_weak.slds-m-top_x-small').textContent)
            .toContain('1 one-time date');
    });

    it('defaults Add to Recurring Annually from the Recurring tab, and not from One-Time', async () => {
        const element = await mount();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        expect(q(element, 'lightning-input[data-field="Is_Recurring_Annually__c"]').checked).toBe(true);
        q(element, 'lightning-button').click(); // Cancel via first footer Cancel — use onclick on Cancel label
        all(element, 'lightning-button').find(btn => btn.label === 'Cancel').click();
        await flush();

        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        expect(q(element, 'lightning-input[data-field="Is_Recurring_Annually__c"]').checked).toBe(false);
    });

    it('after saving from the One-Time tab, stays on One-Time', async () => {
        saveBlackoutWindow.mockResolvedValue('3');
        const element = await mount();
        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        const name = q(element, 'lightning-input[data-field="Name"]');
        name.value = 'Ad hoc';
        Object.defineProperty(name, 'dataset', { configurable: true, get: () => ({ field: 'Name' }) });
        name.dispatchEvent(new CustomEvent('change'));
        const start = q(element, 'lightning-input[data-field="Blackout_Date__c"]');
        start.value = '2026-06-01';
        Object.defineProperty(start, 'dataset', { configurable: true, get: () => ({ field: 'Blackout_Date__c' }) });
        start.dispatchEvent(new CustomEvent('change'));
        await flush();
        all(element, '.slds-modal__footer lightning-button').find(btn => btn.label === 'Save').click();
        await flush();
        expect(saveBlackoutWindow).toHaveBeenCalled();
        expect(saveBlackoutWindow.mock.calls[0][0].record.Is_Recurring_Annually__c).toBe(false);
        expect(all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').getAttribute('aria-selected')).toBe('true');
    });
});
