import { createElement } from 'lwc';
import MarketingDictionaryChannelTab from 'c/marketingDictionaryChannelTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getPersonRecords from '@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords';
import getIndividualRelatedDmos from '@salesforce/apex/MarketingDictionaryManagerController.getIndividualRelatedDmos';
import saveChannelConsent from '@salesforce/apex/MarketingDictionaryManagerController.saveChannelConsent';
import deleteChannelConsent from '@salesforce/apex/MarketingDictionaryManagerController.deleteChannelConsent';
import previewConsentSql from '@salesforce/apex/PersonFilterCountController.previewConsentSql';
import countConsentDefinition from '@salesforce/apex/PersonFilterCountController.countConsentDefinition';

jest.mock('lightning/emptyState', () => require('./stubs/emptyStateStub/emptyStateStub'), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveChannelRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.toggleChannelActive', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteDictionaryRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveCooldownRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteCooldownRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getIndividualRelatedDmos', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveChannelConsent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteChannelConsent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getData360DmoFields', () => ({ default: jest.fn(() => Promise.resolve([])) }), { virtual: true });
jest.mock('@salesforce/apex/PersonFilterCountController.previewSql', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/PersonFilterCountController.getFilterCount', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/PersonFilterCountController.getTotalCount', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/PersonFilterCountController.previewConsentSql', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/PersonFilterCountController.countConsentDefinition', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutDayRule', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutDayRule', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn(() => Promise.resolve([])) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('c/marketingDictionaryRenamePrompt', () => ({ confirmDictionaryRenameIfNeeded: jest.fn().mockResolvedValue(true) }), { virtual: true });
jest.mock('c/marketingDictionaryDeleteHelper', () => ({
    runDictionaryDeleteWithDependencyCheck: jest.fn(),
    isDependencyBlockedMessage: jest.fn(),
    fetchDictionaryDeleteReport: jest.fn(),
    reportHasDependencies: jest.fn().mockReturnValue(false)
}), { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const AUDIENCE_TYPES = [
    { Id: 'at1', Name: 'Customer', Dictionary_Sub_Type__c: 'Audience Type' },
    { Id: 'at2', Name: 'Prospect', Dictionary_Sub_Type__c: 'Audience Type' }
];

const CHANNELS = [{
    Id: 'ch1',
    Name: 'Email',
    Is_Active__c: true,
    Channel_Cooldowns__r: [],
    Channel_Consents__r: [{
        Id: 'cc1',
        Audience_Type_Dict__c: 'at1',
        Audience_Type_Dict__r: { Name: 'Customer' },
        Individual_Filter_JSON__c: JSON.stringify({
            version: 1,
            dmo: 'ssot__Individual__dlm',
            logic: 'AND',
            conditions: [{ field: 'EmailOptIn__c', type: 'boolean', operator: 'eq', value: 'true' }]
        }),
        Related_DMO__c: 'ssot__ContactPointConsent__dlm',
        Related_Join_JSON__c: JSON.stringify({
            fromEntity: 'ssot__ContactPointConsent__dlm',
            toEntity: 'ssot__Individual__dlm',
            fromAttribute: 'ssot__PartyId__c',
            toAttribute: 'ssot__Id__c',
            cardinality: 'NTOONE'
        }),
        Related_Filter_JSON__c: '',
        Cached_Count__c: 1250
    }],
    Blackout_Day_Rules__r: [],
    Channel_Banner_Types__r: [],
    Channel_Banner_Intent_Targets__r: [],
    Channel_Banner_Intents__r: [],
    Channel_Banner_Placements__r: []
}];

const RELATED_DMOS = [{
    label: 'Contact Point Consent (ssot__ContactPointConsent__dlm)',
    value: 'ssot__ContactPointConsent__dlm',
    fromEntity: 'ssot__ContactPointConsent__dlm',
    toEntity: 'ssot__Individual__dlm',
    fromAttribute: 'ssot__PartyId__c',
    toAttribute: 'ssot__Id__c',
    cardinality: 'NTOONE'
}];

describe('c-marketing-dictionary-channel-tab plus tab & consents', () => {
    beforeEach(() => {
        window.sessionStorage.clear();
        getIndividualRelatedDmos.mockResolvedValue(RELATED_DMOS);
        previewConsentSql.mockResolvedValue('SELECT COUNT(*) AS cnt FROM UnifiedIndividual__dlm');
        countConsentDefinition.mockResolvedValue(900);
        saveChannelConsent.mockResolvedValue('cc2');
        deleteChannelConsent.mockResolvedValue();
    });

    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('removes the top New Channel button and opens create from the sidebar plus tab', async () => {
        const element = createElement('c-marketing-dictionary-channel-tab', { is: MarketingDictionaryChannelTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();

        const topNew = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(b => b.label === 'New Channel');
        expect(topNew).toBeUndefined();

        const addWrap = element.shadowRoot.querySelector('.ch-sidebar__add');
        expect(addWrap).not.toBeNull();
        const plus = addWrap.querySelector('lightning-button');
        expect(plus).not.toBeNull();
        expect(plus.label).toBe('New Channel Definition');
        expect(plus.iconName).toBe('utility:add');
        expect(plus.variant).toBe('neutral');
        expect(plus.stretch).toBe(true);
        expect(element.shadowRoot.querySelector('.ch-sidebar__list')).not.toBeNull();
        plus.click();
        await flush();

        expect(element.shadowRoot.querySelector('.slds-modal')).not.toBeNull();
        expect(element.shadowRoot.textContent).toContain('New Channel');
    });

    it('renders the Consents tab after Cooldown Rules with preprinted audience rows, modal, save and clear', async () => {
        const element = createElement('c-marketing-dictionary-channel-tab', { is: MarketingDictionaryChannelTab });
        document.body.appendChild(element);
        getPersonRecords.emit(AUDIENCE_TYPES);
        getChannelRecords.emit(CHANNELS);
        await flush();

        const tabButtons = Array.from(element.shadowRoot.querySelectorAll('.ch-tab-nav__btn'));
        expect(tabButtons.map(b => b.dataset.value)).toEqual(['cooldown', 'consents', 'weekly']);
        const consentsTabBtn = tabButtons[1];
        expect(consentsTabBtn.querySelector('lightning-icon').iconName).toBe('utility:record_consent');

        consentsTabBtn.click();
        await flush();

        const listItems = Array.from(element.shadowRoot.querySelectorAll('.tab-content li.slds-item'));
        expect(listItems).toHaveLength(2);
        expect(listItems[0].textContent).toContain('Customer');
        expect(listItems[0].textContent).toContain('Definition Valid · 1,250');
        expect(listItems[1].textContent).toContain('Prospect');
        expect(listItems[1].textContent).toContain('Not Defined');

        // Open consent modal for Prospect (undefined row)
        const prospectEdit = listItems[1].querySelector('lightning-button-icon[title="Edit consent definition"]');
        prospectEdit.click();
        await flush();

        const modal = element.shadowRoot.querySelector('.slds-modal');
        expect(modal).not.toBeNull();
        expect(modal.textContent).toContain('Define Consent Definition');
        expect(modal.textContent).toContain('Prospect');
        expect(modal.textContent).toContain('UnifiedIndividual');
        expect(modal.textContent).toContain('IndividualIdentityLink');
        expect(modal.textContent).toContain('Individual');
        expect(getIndividualRelatedDmos).toHaveBeenCalledTimes(1);

        const indBuilder = modal.querySelector('c-marketing-dictionary-dmo-filter-builder[data-role="individual-filter"]');
        expect(indBuilder).not.toBeNull();
        expect(indBuilder.dmoApiName).toBe('ssot__Individual__dlm');

        // Select Related DMO and verify second filter builder mounts
        const relatedPicker = Array.from(modal.querySelectorAll('lightning-combobox'))
            .find(el => el.name === 'relatedDmo');
        expect(relatedPicker).not.toBeUndefined();
        relatedPicker.dispatchEvent(new CustomEvent('change', { detail: { value: 'ssot__ContactPointConsent__dlm' } }));
        await flush();

        const relBuilder = modal.querySelector('c-marketing-dictionary-dmo-filter-builder[data-role="related-filter"]');
        expect(relBuilder).not.toBeNull();
        expect(relBuilder.dmoApiName).toBe('ssot__ContactPointConsent__dlm');

        const filterJson = JSON.stringify({
            version: 1,
            dmo: 'ssot__ContactPointConsent__dlm',
            logic: 'AND',
            conditions: [{ field: 'ssot__ConsentStatus__c', type: 'text', operator: 'eq', value: 'OPT_IN' }]
        });
        relBuilder.dispatchEvent(new CustomEvent('filterchange', { detail: { value: filterJson } }));
        await flush();

        // Save runs countConsentDefinition and stores Cached_Count__c
        const saveBtn = Array.from(modal.querySelectorAll('lightning-button')).find(b => b.label === 'Save');
        saveBtn.click();
        await flush();

        expect(countConsentDefinition).toHaveBeenCalledTimes(1);
        expect(saveChannelConsent).toHaveBeenCalledTimes(1);
        const savedPayload = JSON.parse(saveChannelConsent.mock.calls[0][0].consentJson);
        expect(savedPayload.Channel__c).toBe('ch1');
        expect(savedPayload.Audience_Type_Dict__c).toBe('at2');
        expect(savedPayload.Related_DMO__c).toBe('ssot__ContactPointConsent__dlm');
        expect(savedPayload.Cached_Count__c).toBe(900);

        // Clear-in-place delete on defined Customer row
        const customerClear = listItems[0].querySelector('lightning-button-icon[title="Clear consent definition"]');
        customerClear.click();
        await flush();

        const confirmClearBtn = Array.from(element.shadowRoot.querySelectorAll('.slds-modal lightning-button'))
            .find(b => b.label === 'Clear Definition');
        expect(confirmClearBtn).not.toBeUndefined();
        confirmClearBtn.click();
        await flush();

        expect(deleteChannelConsent).toHaveBeenCalledWith({ consentId: 'cc1' });
    });
});
