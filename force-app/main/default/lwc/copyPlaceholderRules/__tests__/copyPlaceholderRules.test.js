import {
    placeholdersForFamily,
    keepAvailablePlaceholders,
    removedPlaceholderNames,
    placeholderScopeHint
} from 'c/copyPlaceholderRules';

const PLACEHOLDERS = [
    { Id: 'g1', Name: 'PH_HOME_MAIN', Product_Family_Dict__c: null },
    { Id: 'g2', Name: 'PH_ACCOUNT_DETAILS_MAIN' },
    { Id: 'l1', Name: 'PH_PRODUCTS_LOANS_MAIN', Product_Family_Dict__c: 'pfLoan' },
    { Id: 'c1', Name: 'PH_CARD_DETAILS_MAIN', Product_Family_Dict__c: 'pfCard' }
];

describe('copyPlaceholderRules', () => {
    it('offers only generic placeholders until a product family is chosen', () => {
        expect(placeholdersForFamily(PLACEHOLDERS, null).map(p => p.Id)).toEqual(['g1', 'g2']);
        expect(placeholdersForFamily(PLACEHOLDERS, '').map(p => p.Id)).toEqual(['g1', 'g2']);
    });

    it('offers the generic placeholders and those tied to the chosen product family', () => {
        expect(placeholdersForFamily(PLACEHOLDERS, 'pfLoan').map(p => p.Id)).toEqual(['g1', 'g2', 'l1']);
        expect(placeholdersForFamily(PLACEHOLDERS, 'pfCard').map(p => p.Id)).toEqual(['g1', 'g2', 'c1']);
    });

    it('treats a product family without placeholders as generic only', () => {
        expect(placeholdersForFamily(PLACEHOLDERS, 'pfOther').map(p => p.Id)).toEqual(['g1', 'g2']);
    });

    it('handles missing data', () => {
        expect(placeholdersForFamily(undefined, 'pfLoan')).toEqual([]);
        expect(keepAvailablePlaceholders(undefined, undefined)).toEqual([]);
    });

    it('keeps the selection that is still available and drops the rest, in order', () => {
        const available = placeholdersForFamily(PLACEHOLDERS, 'pfCard');
        expect(keepAvailablePlaceholders(['l1', 'g2', 'c1', 'g1'], available)).toEqual(['g2', 'c1', 'g1']);
        expect(removedPlaceholderNames(['l1', 'g2', 'c1'], available, PLACEHOLDERS)).toEqual(['PH_PRODUCTS_LOANS_MAIN']);
    });

    it('explains what is shown and what was removed', () => {
        expect(placeholderScopeHint(null, [])).toContain('Select a product family');
        expect(placeholderScopeHint('Cash Loan', [])).toBe('Showing generic placeholders and those for Cash Loan.');
        expect(placeholderScopeHint('Credit Card', ['PH_LOANS'])).toContain('Removed from the selection');
        expect(placeholderScopeHint('Credit Card', ['PH_LOANS'])).toContain('PH_LOANS');
    });
});
