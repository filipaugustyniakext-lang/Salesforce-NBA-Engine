/**
 * Which banner placeholders a Copy Center message can use. A placeholder that is not tied to a product family in the
 * Marketing Dictionary is generic and always available. One that is tied to a product family is only available for
 * messages of that product family.
 */

export function placeholdersForFamily(placeholders, productFamilyId) {
    return (placeholders || []).filter(p => !p.Product_Family_Dict__c
        || (!!productFamilyId && p.Product_Family_Dict__c === productFamilyId));
}

/** Selected ids that are still available, in their original order. */
export function keepAvailablePlaceholders(selectedIds, availablePlaceholders) {
    const available = new Set((availablePlaceholders || []).map(p => p.Id));
    return (selectedIds || []).filter(id => available.has(id));
}

export function removedPlaceholderNames(selectedIds, availablePlaceholders, allPlaceholders) {
    const kept = new Set(keepAvailablePlaceholders(selectedIds, availablePlaceholders));
    const nameById = new Map((allPlaceholders || []).map(p => [p.Id, p.Name]));
    return (selectedIds || []).filter(id => !kept.has(id)).map(id => nameById.get(id) || id);
}

export function placeholderScopeHint(productFamilyName, removedNames) {
    const base = productFamilyName
        ? `Showing generic placeholders and those for ${productFamilyName}.`
        : 'Showing generic placeholders. Select a product family to also see the placeholders tied to it.';
    if (removedNames && removedNames.length) {
        return `${base} Removed from the selection because they belong to another product family: ${removedNames.join(', ')}.`;
    }
    return base;
}
