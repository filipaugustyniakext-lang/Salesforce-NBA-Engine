import { createElement } from 'lwc';
import MarketingDictionaryAppTab from 'c/marketingDictionaryAppTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const CHANNELS = [{
    Id: 'banner1',
    Name: 'Banner',
    Is_Active__c: true,
    Channel_Banner_Intent_Targets__r: [
        { Id: 't1', Name: 'Savings' },
        { Id: 't2', Name: 'Deposit' }
    ],
    Channel_Banner_Intents__r: [
        { Id: 'i1', Name: 'CLOSE_ACCOUNT', Intent_Target__c: 't1', Intent_Target__r: { Name: 'Savings' } },
        { Id: 'i2', Name: 'CREATE_NEW_DEPOSIT', Intent_Target__c: 't2', Intent_Target__r: { Name: 'Deposit' } }
    ],
    Channel_Cooldowns__r: [],
    Blackout_Day_Rules__r: [],
    Channel_Banner_Types__r: [],
    Channel_Banner_Placements__r: []
}];

describe('c-marketing-dictionary-app-tab intents', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    async function mount() {
        const element = createElement('c-marketing-dictionary-app-tab', { is: MarketingDictionaryAppTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();
        return element;
    }

    it('shows Intents vertical tab and target list tabs with trailing add', async () => {
        const element = await mount();
        expect(element.shadowRoot.textContent).toContain('Intents');
        expect(element.shadowRoot.textContent).toContain('Savings');
        expect(element.shadowRoot.textContent).toContain('Deposit');
        expect(element.shadowRoot.querySelector('.md-tab-add')).not.toBeNull();
        expect(element.shadowRoot.querySelector('.intent-target-badge')).toBeNull();
    });

    it('filters intents by the selected target tab', async () => {
        const element = await mount();
        // Targets sort alphabetically: Deposit first, then Savings.
        expect(element.shadowRoot.textContent).toContain('CREATE_NEW_DEPOSIT');
        expect(element.shadowRoot.textContent).not.toContain('CLOSE_ACCOUNT');

        const savings = Array.from(element.shadowRoot.querySelectorAll('.slds-tabs_default__link'))
            .find(a => a.getAttribute('data-id') === 't1');
        savings.click();
        await flush();

        expect(element.shadowRoot.textContent).toContain('CLOSE_ACCOUNT');
        expect(element.shadowRoot.textContent).not.toContain('CREATE_NEW_DEPOSIT');
    });
});
