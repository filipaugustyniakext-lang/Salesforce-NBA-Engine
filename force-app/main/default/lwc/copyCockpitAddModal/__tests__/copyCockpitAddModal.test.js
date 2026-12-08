import { createElement } from 'lwc';
import CopyCockpitAddModal from 'c/copyCockpitAddModal';
import getProductFamilies from '@salesforce/apex/CopyCockpitController.getProductFamilies';
import getPlaceholders from '@salesforce/apex/CopyCockpitController.getPlaceholders';
import getMarketingLocales from '@salesforce/apex/CopyCockpitController.getMarketingLocales';
import getSelectableTemplates from '@salesforce/apex/ChannelTemplateController.getSelectableTemplates';
import getActiveOffersByFamily from '@salesforce/apex/CopyCockpitController.getActiveOffersByFamily';
import getBusinessTemplates from '@salesforce/apex/CopyCockpitController.getBusinessTemplates';
import getProductFamilyForOffer from '@salesforce/apex/CopyCockpitController.getProductFamilyForOffer';

jest.mock('@salesforce/apex/CopyCockpitController.getProductFamilies', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getPlaceholders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getMarketingLocales', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/SalesforceLocaleController.getSalesforceLocales', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ChannelTemplateController.getSelectableTemplates', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getActiveOffersByFamily', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getBusinessTemplates', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getProductFamilyForOffer', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/CopyCockpitController.getStemVariantInfo', () => ({ default: jest.fn().mockResolvedValue({ variants: [] }) }), { virtual: true });

const FAMILIES = [{ Id: 'f1', Name: 'Cash Loan' }, { Id: 'f2', Name: 'Mortgage' }];
const TEMPLATES = [
    { id: 't1', name: 'Hero', packageLabel: '' },
    { id: 't2', name: 'Compact', packageLabel: '' }
];
const PLACEHOLDERS = [
    { Id: 'p1', Name: 'Generic' },
    { Id: 'p2', Name: 'Loan only', Product_Family_Dict__c: 'f1' },
    { Id: 'p3', Name: 'Mortgage only', Product_Family_Dict__c: 'f2' }
];
const BUSINESS_TEMPLATES = [
    {
        Id: 'b1',
        Name: 'Welcome hero',
        MessageName__c: 'Welcome hero',
        Source_Template__c: 't2',
        Source_Template__r: { Name: 'Compact' },
        Product_Family__c: 'f1',
        Product_Family__r: { Name: 'Cash Loan' },
        Message_Settings_JSON__c: '{"placeholderIds":["p1","p2"]}'
    }
];
const LOCALES = [{ Name: 'pl_PL', Is_Default__c: true }];

const flush = () => Promise.resolve().then(() => Promise.resolve());

const EDIT_STATE = {
    messageName: 'BAN_PL_Test_Welcome',
    channelPrefix: 'BAN',
    localeToken: 'pl_PL',
    messageNamePart: 'Test_Welcome',
    productFamilyId: 'f1',
    productFamilyName: 'Cash Loan',
    offerId: 'o1',
    offerName: 'Inactive offer',
    sourceTemplateId: 't2'
};

function build(props) {
    const el = createElement('c-copy-cockpit-add-modal', { is: CopyCockpitAddModal });
    Object.assign(el, { channelName: 'Banner', channelType: 'Banner' }, props);
    document.body.appendChild(el);
    getProductFamilies.emit(FAMILIES);
    getPlaceholders.emit(PLACEHOLDERS);
    getMarketingLocales.emit(LOCALES);
    getSelectableTemplates.emit(TEMPLATES);
    return el;
}

const text = el => el.shadowRoot.textContent;
const buttons = el => Array.from(el.shadowRoot.querySelectorAll('lightning-button'));
const byLabel = (el, label) => buttons(el).find(b => b.label === label);

describe('c-copy-cockpit-add-modal', () => {
    beforeEach(() => {
        getActiveOffersByFamily.mockResolvedValue([{ Id: 'o2', Name: 'Active offer' }]);
        getProductFamilyForOffer.mockResolvedValue({ Id: 'f1', Name: 'Cash Loan' });
        getBusinessTemplates.mockResolvedValue(BUSINESS_TEMPLATES);
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    it('create mode keeps the create footer and the placeholders section', async () => {
        const el = build({});
        await flush();
        expect(text(el)).toContain('New Banner Message');
        expect(text(el)).toContain('Placeholders');
        expect(byLabel(el, 'Save as Draft')).toBeTruthy();
        expect(byLabel(el, 'Create & Edit')).toBeTruthy();
        expect(byLabel(el, 'Save Settings')).toBeFalsy();
    });

    it('edit mode shows the same sections prefilled, without create-only parts', async () => {
        const el = build({ mode: 'edit', initialState: EDIT_STATE });
        await flush();
        expect(text(el)).toContain('Message settings');
        expect(text(el)).toContain('BAN_PL_Test_Welcome');
        expect(text(el)).toContain('Placeholders');
        expect(byLabel(el, 'Save Settings')).toBeTruthy();
        expect(byLabel(el, 'Save as Draft')).toBeFalsy();

        const inputs = Array.from(el.shadowRoot.querySelectorAll('lightning-input'));
        const name = inputs.find(i => i.label === 'Message Name');
        const variant = inputs.find(i => i.label === 'Variant');
        expect(name.value).toBe('Test_Welcome');
        expect(name.disabled).toBe(true);
        expect(variant.value).toBe('All');

        const combos = Array.from(el.shadowRoot.querySelectorAll('lightning-combobox'));
        expect(combos.find(c => c.label === 'Locale').disabled).toBe(true);
        expect(combos.find(c => c.label === 'Product Family').value).toBe('f1');
    });

    it('edit mode loads the offers of the family and keeps an inactive current offer selectable', async () => {
        const el = build({ mode: 'edit', initialState: EDIT_STATE });
        await flush();
        await flush();
        expect(getActiveOffersByFamily).toHaveBeenCalledWith({ familyName: 'Cash Loan' });
        const offer = Array.from(el.shadowRoot.querySelectorAll('lightning-combobox'))
            .find(c => c.label === 'Offer (optional)');
        expect(offer.value).toBe('o1');
        expect(offer.options.map(o => o.value)).toEqual(['o1', 'o2']);
    });

    it('edit mode finds the family from the current offer when the message has none', async () => {
        const el = build({
            mode: 'edit',
            initialState: { ...EDIT_STATE, productFamilyId: null, productFamilyName: null }
        });
        await flush();
        await flush();
        expect(getProductFamilyForOffer).toHaveBeenCalledWith({ offerId: 'o1' });
        const family = Array.from(el.shadowRoot.querySelectorAll('lightning-combobox'))
            .find(c => c.label === 'Product Family');
        expect(family.value).toBe('f1');
    });

    it('edit mode saves the settings with the name locked by default', async () => {
        const el = build({ mode: 'edit', initialState: EDIT_STATE });
        const onSave = jest.fn();
        el.addEventListener('save', onSave);
        await flush();
        await flush();

        byLabel(el, 'Save Settings').click();
        expect(onSave).toHaveBeenCalledTimes(1);
        expect(onSave.mock.calls[0][0].detail).toEqual({
            mode: 'edit',
            nameEdited: false,
            localeToken: 'pl_PL',
            messageNamePart: 'Test_Welcome',
            productFamilyId: 'f1',
            productFamilyName: 'Cash Loan',
            offerId: 'o1',
            sourceTemplateId: 't2',
            businessTemplateId: null
        });
    });

    it('edit mode shows the saved placeholders and only reports them once they are changed', async () => {
        const el = build({ mode: 'edit', initialState: { ...EDIT_STATE, placeholderIds: ['p2', 'p1'] } });
        const onSave = jest.fn();
        el.addEventListener('save', onSave);
        await flush();
        await flush();

        const listbox = el.shadowRoot.querySelector('lightning-dual-listbox');
        expect(listbox.value).toEqual(['p2', 'p1']);
        expect(listbox.options.map(o => o.value)).toEqual(['p1', 'p2']);

        byLabel(el, 'Save Settings').click();
        expect(onSave.mock.calls[0][0].detail.placeholderIds).toBeUndefined();

        listbox.dispatchEvent(new CustomEvent('change', { detail: { value: ['p1'] } }));
        await flush();
        byLabel(el, 'Save Settings').click();
        expect(onSave.mock.calls[1][0].detail.placeholderIds).toEqual(['p1']);
    });

    it('edit mode can save with every placeholder removed', async () => {
        const el = build({ mode: 'edit', initialState: { ...EDIT_STATE, placeholderIds: ['p1'] } });
        const onSave = jest.fn();
        el.addEventListener('save', onSave);
        await flush();
        await flush();

        el.shadowRoot.querySelector('lightning-dual-listbox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: [] } }));
        await flush();
        byLabel(el, 'Save Settings').click();
        expect(onSave.mock.calls[0][0].detail.placeholderIds).toEqual([]);
    });

    it('edit mode does not save placeholders that belong to another product family', async () => {
        const el = build({ mode: 'edit', initialState: { ...EDIT_STATE, placeholderIds: ['p3', 'p1'] } });
        const onSave = jest.fn();
        el.addEventListener('save', onSave);
        await flush();
        await flush();

        el.shadowRoot.querySelector('lightning-dual-listbox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: ['p3', 'p1'] } }));
        await flush();
        byLabel(el, 'Save Settings').click();
        expect(onSave.mock.calls[0][0].detail.placeholderIds).toEqual(['p1']);
    });

    it('edit mode unlocks the name and reports the edit', async () => {
        const el = build({ mode: 'edit', initialState: EDIT_STATE });
        const onSave = jest.fn();
        const onNaming = jest.fn();
        el.addEventListener('save', onSave);
        el.addEventListener('namingchange', onNaming);
        await flush();

        el.shadowRoot.querySelector('lightning-button-icon').click();
        await flush();
        expect(onNaming).toHaveBeenCalled();
        const name = Array.from(el.shadowRoot.querySelectorAll('lightning-input'))
            .find(i => i.label === 'Message Name');
        expect(name.disabled).toBe(false);

        name.value = 'Renamed';
        name.dispatchEvent(new CustomEvent('change'));
        await flush();
        byLabel(el, 'Save Settings').click();
        expect(onSave.mock.calls[0][0].detail.nameEdited).toBe(true);
        expect(onSave.mock.calls[0][0].detail.messageNamePart).toBe('Renamed');
    });

    it('edit mode shows the error from the parent and disables the buttons while saving', async () => {
        const el = build({
            mode: 'edit',
            initialState: EDIT_STATE,
            errorMessage: 'A message with this name already exists.',
            saving: true
        });
        await flush();
        expect(text(el)).toContain('A message with this name already exists.');
        expect(byLabel(el, 'Save Settings').disabled).toBe(true);
        expect(byLabel(el, 'Cancel').disabled).toBe(true);
    });

    describe('creation method', () => {
        const radio = el => el.shadowRoot.querySelector('lightning-radio-group');
        const tiles = el => Array.from(el.shadowRoot.querySelectorAll('.add-modal-tile'));
        const pick = async (el, method) => {
            radio(el).dispatchEvent(new CustomEvent('change', { detail: { value: method } }));
            await flush();
        };

        it('offers master and business templates and defaults to master templates', async () => {
            const el = build({});
            await flush();
            expect(text(el)).toContain('Creation Method');
            expect(text(el)).not.toContain('Message Type');
            expect(radio(el).options.map(o => o.label)).toEqual(['From Master Template', 'From Business Template']);
            expect(radio(el).value).toBe('master');
            expect(tiles(el).map(t => t.dataset.value)).toEqual(['t1', 't2']);
        });

        it('has no separate Source Template field on any channel and picks the master template from the tiles', async () => {
            for (const channelType of ['Banner', 'Email', 'Push']) {
                const el = build({ channelName: channelType, channelType });
                const onSave = jest.fn();
                el.addEventListener('save', onSave);
                await flush();
                const labels = Array.from(el.shadowRoot.querySelectorAll('lightning-combobox')).map(c => c.label);
                expect(labels).not.toContain('Source Template');
                expect(labels).toContain('Product Family');
                expect(radio(el)).toBeTruthy();
                tiles(el).find(t => t.dataset.value === 't2').click();
                await flush();
                expect(tiles(el).find(t => t.dataset.value === 't2').className).toContain('add-modal-tile_selected');
                document.body.removeChild(el);
            }
        });

        it('lists the Business Templates of the channel type when From Business Template is chosen', async () => {
            const el = build({});
            await flush();
            await pick(el, 'business');
            expect(getBusinessTemplates).toHaveBeenCalledWith({ channelType: 'Banner' });
            expect(tiles(el).map(t => t.dataset.value)).toEqual(['b1']);
            expect(text(el)).toContain('Compact · Cash Loan');
        });

        it('explains when the channel has no Business Templates', async () => {
            getBusinessTemplates.mockResolvedValue([]);
            const el = build({});
            await flush();
            await pick(el, 'business');
            expect(text(el)).toContain('No Business Templates are saved for this channel yet');
        });

        it('creates a message from the chosen Business Template and takes over its preset', async () => {
            const el = build({});
            const onSave = jest.fn();
            el.addEventListener('save', onSave);
            await flush();

            const locale = Array.from(el.shadowRoot.querySelectorAll('lightning-combobox')).find(c => c.label === 'Locale');
            expect(locale).toBeTruthy();
            const name = Array.from(el.shadowRoot.querySelectorAll('lightning-input')).find(i => i.label === 'Message Name');
            name.value = 'Welcome';
            name.dispatchEvent(new CustomEvent('change'));
            await pick(el, 'business');
            tiles(el)[0].click();
            await flush();
            await flush();

            expect(el.shadowRoot.querySelector('lightning-dual-listbox').value).toEqual(['p1', 'p2']);
            byLabel(el, 'Save as Draft').click();
            const detail = onSave.mock.calls[0][0].detail;
            expect(detail.businessTemplateId).toBe('b1');
            expect(detail.sourceTemplateId).toBe('t2');
            expect(detail.productFamilyId).toBe('f1');
            expect(detail.messageSubtype).toBeNull();
        });

        it('cannot be saved before a Business Template is chosen', async () => {
            const el = build({});
            await flush();
            await pick(el, 'business');
            expect(text(el)).toContain('Please select a Business Template.');
            expect(byLabel(el, 'Save as Draft').disabled).toBe(true);
        });

        it('edit mode shows the creation method, preselected from the current template', async () => {
            const el = build({ mode: 'edit', initialState: EDIT_STATE });
            await flush();
            expect(radio(el)).toBeTruthy();
            expect(radio(el).value).toBe('master');
            expect(radio(el).disabled).toBeFalsy();
            expect(getBusinessTemplates).toHaveBeenCalledWith({ channelType: 'Banner' });
            expect(text(el)).toContain('Creation Method');
        });

        it('edit mode of a message created from a Business Template starts on that method', async () => {
            const el = build({ mode: 'edit', initialState: { ...EDIT_STATE, businessTemplateId: 'b1' } });
            const onSave = jest.fn();
            el.addEventListener('save', onSave);
            await flush();
            await flush();
            expect(radio(el).value).toBe('business');
            expect(tiles(el).map(t => t.dataset.value)).toEqual(['b1']);
            byLabel(el, 'Save Settings').click();
            expect(onSave.mock.calls[0][0].detail.businessTemplateId).toBe('b1');
        });

        it('edit mode switches to a Business Template without touching the family or placeholders', async () => {
            const el = build({ mode: 'edit', initialState: { ...EDIT_STATE, productFamilyId: 'f2', productFamilyName: 'Mortgage' } });
            const onSave = jest.fn();
            el.addEventListener('save', onSave);
            await flush();
            await pick(el, 'business');
            expect(byLabel(el, 'Save Settings').disabled).toBe(true);
            tiles(el)[0].click();
            await flush();
            byLabel(el, 'Save Settings').click();
            const detail = onSave.mock.calls[0][0].detail;
            expect(detail.businessTemplateId).toBe('b1');
            expect(detail.sourceTemplateId).toBe('t2');
            expect(detail.productFamilyId).toBe('f2');
        });

        it('locks the creation method and the tiles while the message is Live', async () => {
            const el = build({ mode: 'edit', initialState: EDIT_STATE, templateChangeLocked: true });
            const onSave = jest.fn();
            el.addEventListener('save', onSave);
            await flush();
            expect(radio(el).disabled).toBe(true);
            expect(text(el)).toContain('A Live message cannot change its template');
            const tile = tiles(el).find(t => t.dataset.value === 't1');
            expect(tile.className).toContain('add-modal-tile_disabled');
            tile.click();
            await flush();
            byLabel(el, 'Save Settings').click();
            expect(onSave.mock.calls[0][0].detail.sourceTemplateId).toBe('t2');
        });
    });
});
