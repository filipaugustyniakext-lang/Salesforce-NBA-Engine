import { createElement } from 'lwc';
import MarketingDictionaryCampaignTab from 'c/marketingDictionaryCampaignTab';
import getCampaignRecords from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords';
import getPersonRecords from '@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords';
import getTiers from '@salesforce/apex/MarketingDictionaryManagerController.getTiers';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getTiers', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const RECORDS = [
    { Id: 'tg1', Name: 'Sales', Dictionary_Sub_Type__c: 'Topic Group' },
    { Id: 'tg2', Name: 'Relational', Dictionary_Sub_Type__c: 'Topic Group' },
    {
        Id: 't1', Name: 'Up-Sell', Dictionary_Sub_Type__c: 'Topic',
        Topic_Group_Dict__c: 'tg1', Topic_Group_Dict__r: { Name: 'Sales' },
        Topic_Description__c: 'Upsell topic', Impact_Campaign_Score_Logic__c: true
    },
    {
        Id: 't2', Name: 'Relational', Dictionary_Sub_Type__c: 'Topic',
        Topic_Group_Dict__c: 'tg2', Topic_Group_Dict__r: { Name: 'Relational' },
        Topic_Description__c: 'Relational topic', Impact_Campaign_Score_Logic__c: false
    }
];

describe('c-marketing-dictionary-campaign-tab topic group tabs', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    async function mountTopics() {
        const element = createElement('c-marketing-dictionary-campaign-tab', { is: MarketingDictionaryCampaignTab });
        document.body.appendChild(element);
        getCampaignRecords.emit(RECORDS);
        getPersonRecords.emit([]);
        getTiers.emit([]);
        await flush();
        const topicsNav = element.shadowRoot.querySelector('button[data-tab="topics"]');
        expect(topicsNav).toBeTruthy();
        topicsNav.click();
        await flush();
        return element;
    }

    it('renders topic group tabs with a trailing add tab and hides badge UI', async () => {
        const element = await mountTopics();
        expect(element.shadowRoot.querySelector('.md-tab-add')).not.toBeNull();
        expect(element.shadowRoot.textContent).toContain('Sales');
        expect(element.shadowRoot.textContent).toContain('Relational');
        expect(element.shadowRoot.querySelector('.cd-group-badge')).toBeNull();
    });

    it('filters topics by the selected topic group tab', async () => {
        const element = await mountTopics();
        expect(element.shadowRoot.textContent).toContain('Up-Sell');
        expect(element.shadowRoot.textContent).not.toMatch(/Relational topic/);

        const relationalTab = Array.from(element.shadowRoot.querySelectorAll('.slds-tabs_default__link'))
            .find(a => a.getAttribute('data-id') === 'tg2' || a.textContent.trim().startsWith('Relational'));
        expect(relationalTab).toBeTruthy();
        relationalTab.click();
        await flush();

        expect(element.shadowRoot.textContent).toContain('Relational');
        expect(element.shadowRoot.textContent).not.toContain('Up-Sell');
    });
});
