import { createElement } from 'lwc';
import MarketingDictionaryScoringTab from 'c/marketingDictionaryScoringTab';
import getCampaignRecords from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords';
import getScoringModelSettings from '@salesforce/apex/MarketingDictionaryManagerController.getScoringModelSettings';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getScoringModelSettings', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getProductFamilyDependencies', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getFamilyOfNeedsCustomerTypes', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getOfferingDefinitionSettings', () => ({ default: jest.fn(() => Promise.resolve({ productFamilies: true, familiesOfNeeds: false })) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn(() => Promise.resolve([])) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getProductFamilyByRecordType', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getProductFamilyCustomerTypes', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const RECORDS = [
    { Id: 'g1', Name: 'Client Models', Dictionary_Sub_Type__c: 'Scoring Model Group' },
    { Id: 'g2', Name: 'Apriori Score', Dictionary_Sub_Type__c: 'Scoring Model Group' },
    {
        Id: 'm1', Name: 'Credit Card Limit Increase', Model_Id__c: '7',
        Dictionary_Sub_Type__c: 'Scoring Model', Scoring_Model_Group_Dict__c: 'g1',
        Scoring_Model_Group_Dict__r: { Name: 'Client Models' }, Is_Active__c: true
    },
    {
        Id: 'm2', Name: 'Apriori Base', Model_Id__c: '1',
        Dictionary_Sub_Type__c: 'Scoring Model', Scoring_Model_Group_Dict__c: 'g2',
        Scoring_Model_Group_Dict__r: { Name: 'Apriori Score' }, Is_Active__c: true
    }
];

describe('c-marketing-dictionary-scoring-tab model group tabs', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    async function mount() {
        const element = createElement('c-marketing-dictionary-scoring-tab', { is: MarketingDictionaryScoringTab });
        document.body.appendChild(element);
        getCampaignRecords.emit(RECORDS);
        getScoringModelSettings.emit([]);
        await flush();
        return element;
    }

    it('renders one tab per model group plus a trailing add tab', async () => {
        const element = await mount();
        const tabs = element.shadowRoot.querySelectorAll('.slds-tabs_default__nav > li');
        expect(tabs).toHaveLength(3);
        expect(element.shadowRoot.textContent).toContain('Client Models');
        expect(element.shadowRoot.textContent).toContain('Apriori Score');
        expect(element.shadowRoot.querySelector('.md-tab-add')).not.toBeNull();
        expect(element.shadowRoot.querySelector('.cd-badge-row')).toBeNull();
    });

    it('filters model definitions to the selected group tab', async () => {
        const element = await mount();
        expect(element.shadowRoot.textContent).toContain('Credit Card Limit Increase');
        expect(element.shadowRoot.textContent).not.toContain('Apriori Base');

        const apriori = Array.from(element.shadowRoot.querySelectorAll('.slds-tabs_default__link'))
            .find(a => a.textContent.includes('Apriori Score'));
        apriori.click();
        await flush();

        expect(element.shadowRoot.textContent).toContain('Apriori Base');
        expect(element.shadowRoot.textContent).not.toContain('Credit Card Limit Increase');
    });

    it('opens add model group from the plus tab', async () => {
        const element = await mount();
        element.shadowRoot.querySelector('.md-tab-add').click();
        await flush();
        expect(element.shadowRoot.querySelector('.slds-modal')).not.toBeNull();
        expect(element.shadowRoot.textContent).toContain('Add Model Group');
    });
});
