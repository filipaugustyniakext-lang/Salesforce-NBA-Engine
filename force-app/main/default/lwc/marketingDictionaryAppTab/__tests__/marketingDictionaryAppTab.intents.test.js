import { createElement } from 'lwc';
import MarketingDictionaryAppTab from 'c/marketingDictionaryAppTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getBannerIntentTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets';
import getBannerIntentRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords';
import getBannerPlacementRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords';
import getBannerRedirectTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets';
import getBannerRedirectRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords';
import saveBannerIntentsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerRedirectsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerRedirect', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn() }), { virtual: true });

const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};

const CHANNELS = [{
    Id: 'a0V000000000001AAA',
    Name: 'Banner',
    Is_Active__c: true,
    Channel_Banner_Intent_Targets__r: [
        { Id: 'a0k000000000001AAA', Name: 'Benefits' }
    ],
    Channel_Banner_Intents__r: [
        { Id: 'a0l000000000001AAA', Name: 'SHOW_BENEFITS', Intent_Target__c: 'a0k000000000001AAA', Intent_Target__r: { Name: 'Benefits' } }
    ],
    Channel_Banner_Placements__r: [],
    Channel_Banner_Types__r: []
}];

const TARGETS = [
    { Id: 'a0k000000000001AAA', Name: 'Benefits', Channel__c: 'a0V000000000001AAA' },
    { Id: 'a0k000000000002AAA', Name: 'Deposit', Channel__c: 'a0V000000000001AAA' }
];

const INTENTS = [
    { Id: 'a0l000000000001AAA', Name: 'SHOW_BENEFITS', Channel__c: 'a0V000000000001AAA', Intent_Target__c: 'a0k000000000001AAA', Intent_Target__r: { Name: 'Benefits' } },
    { Id: 'a0l000000000002AAA', Name: 'SHOW_DEPOSIT', Channel__c: 'a0V000000000001AAA', Intent_Target__c: 'a0k000000000002AAA', Intent_Target__r: { Name: 'Deposit' } }
];

describe('c-marketing-dictionary-app-tab intents', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    async function mount() {
        getProductOfferingCatalogue.mockResolvedValue([]);
        getBannerIntentTargets.mockResolvedValue(TARGETS);
        getBannerIntentRecords.mockResolvedValue(INTENTS);
        getBannerPlacementRecords.mockResolvedValue([]);
        getBannerRedirectTargets.mockResolvedValue([]);
        getBannerRedirectRecords.mockResolvedValue([]);
        const element = createElement('c-marketing-dictionary-app-tab', { is: MarketingDictionaryAppTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();
        return element;
    }

    it('shows intents from the dedicated loader even when the channel subquery is incomplete', async () => {
        const element = await mount();
        const deposit = Array.from(element.shadowRoot.querySelectorAll('.target-tab-nav__btn'))
            .find(btn => btn.getAttribute('data-id') === 'a0k000000000002AAA');
        expect(deposit).not.toBeNull();
        expect(deposit.textContent).toContain('1');

        deposit.click();
        await flush();

        expect(element.shadowRoot.textContent).toContain('SHOW_DEPOSIT');
        expect(element.shadowRoot.textContent).not.toContain('SHOW_BENEFITS');
        expect(element.shadowRoot.textContent).not.toContain('No intents in this target yet.');
    });

    it('reloads intents after saving from a target tab', async () => {
        const element = await mount();
        const deposit = Array.from(element.shadowRoot.querySelectorAll('.target-tab-nav__btn'))
            .find(btn => btn.getAttribute('data-id') === 'a0k000000000002AAA');
        deposit.click();
        await flush();

        saveBannerIntentsBulk.mockResolvedValue();
        getBannerIntentRecords.mockResolvedValue([
            ...INTENTS,
            { Id: 'a0l000000000003AAA', Name: 'testd', Channel__c: 'a0V000000000001AAA', Intent_Target__c: 'a0k000000000002AAA', Intent_Target__r: { Name: 'Deposit' } }
        ]);

        Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(btn => btn.label === 'Add Intents')
            .click();
        await flush();

        const textarea = element.shadowRoot.querySelector('lightning-textarea');
        textarea.value = 'testd';
        textarea.dispatchEvent(new CustomEvent('change', { detail: { value: 'testd' } }));
        await flush();

        const save = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(btn => btn.label === 'Save Intent');
        save.click();
        await flush();

        expect(saveBannerIntentsBulk).toHaveBeenCalled();
        const payload = JSON.parse(saveBannerIntentsBulk.mock.calls[0][0].intentsJson);
        expect(payload[0].Name).toBe('testd');
        expect(payload[0].Intent_Target__c).toBe('a0k000000000002AAA');
        expect(element.shadowRoot.textContent).toContain('testd');
    });
});
