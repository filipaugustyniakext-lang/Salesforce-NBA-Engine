import { LightningElement, track } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getTagDictionaryData from '@salesforce/apex/ContentTagDictionaryController.getTagDictionaryData';
import saveTag from '@salesforce/apex/ContentTagDictionaryController.saveTag';
import toggleTagActive from '@salesforce/apex/ContentTagDictionaryController.toggleTagActive';
import saveCategory from '@salesforce/apex/ContentTagDictionaryController.saveCategory';
import deleteCategory from '@salesforce/apex/ContentTagDictionaryController.deleteCategory';

// Dimensions whose tags never carry a category (mirrors ContentTagDictionaryController).
const NO_CATEGORY_DIMENSIONS = ['Formality Tone', 'CTA Intensity', 'Styling'];

const DIMENSIONS = [
    { value: 'Subject', label: 'Subject (Product Family)', required: true, selectionRule: 'Single choice · Required · Sourced from Product Family' },
    { value: 'Formality Tone', label: 'Formality Tone', required: true, selectionRule: 'Single choice · Required · Locked when variant is active' },
    { value: 'CTA Intensity', label: 'CTA Intensity', required: true, selectionRule: 'Single choice · Required · Locked when variant is active' },
    { value: 'Value Proposition', label: 'Value Proposition', required: true, selectionRule: 'Multi-select (at least 1) · Required · Grouped by Category' },
    { value: 'Context', label: 'Context', required: false, selectionRule: 'Multi-select · Optional · Lifestyle, Seasonality, Trigger' },
    { value: 'Styling', label: 'Styling', required: false, selectionRule: 'Multi-select · Optional' }
];

const SUB_GROUP_OPTIONS = [
    { label: 'Lifestyle', value: 'Lifestyle' },
    { label: 'Seasonality', value: 'Seasonality' },
    { label: 'Trigger', value: 'Trigger' }
];

export default class MarketingDictionaryContentTaggingTab extends LightningElement {
    @track subjects = [];
    @track tags = [];
    @track activeDimension = 'Subject';
    @track searchTerm = '';
    @track showInactive = false;
    @track isLoading = true;
    @track isModalOpen = false;
    @track isSaving = false;
    @track form = {};
    @track categories = [];
    @track showCategories = false;
    @track isCategoryModalOpen = false;
    @track isCategorySaving = false;
    @track categoryForm = {};

    connectedCallback() {
        this.loadData();
    }

    async loadData() {
        this.isLoading = true;
        try {
            const data = await getTagDictionaryData();
            this.subjects = data.subjects || [];
            this.tags = data.tags || [];
            this.categories = data.categories || [];
        } catch (err) {
            this.showToast('Error loading Content Tagging', this.extractError(err), 'error');
        } finally {
            this.isLoading = false;
        }
    }

    get dimensionTabs() {
        return DIMENSIONS.map(d => {
            const count = d.value === 'Subject'
                ? this.subjects.filter(s => this.showInactive || s.isActive).length
                : this.tags.filter(t => t.dimension === d.value && (this.showInactive || t.isActive)).length;
            return { ...d, labelWithCount: `${d.label} (${count})` };
        });
    }

    get activeDimensionMeta() {
        return DIMENSIONS.find(d => d.value === this.activeDimension) || DIMENSIONS[0];
    }

    get isSubjectTab() {
        return this.activeDimension === 'Subject';
    }

    get isContextTab() {
        return this.activeDimension === 'Context';
    }

    get dimensionOptions() {
        return DIMENSIONS.filter(d => d.value !== 'Subject').map(d => ({ label: d.label, value: d.value }));
    }

    get subGroupOptions() {
        return SUB_GROUP_OPTIONS;
    }

    get isFormContext() {
        return this.form.dimension === 'Context';
    }

    get isFormCategoryDisabled() {
        return NO_CATEGORY_DIMENSIONS.includes(this.form.dimension);
    }

    get formCategoryOptions() {
        const dim = this.form.dimension;
        return [{ label: '— None —', value: '' }].concat(
            this.categories
                .filter(c => c.dimension === dim)
                .map(c => ({ label: c.name, value: c.id }))
        );
    }

    get formCategoryPlaceholder() {
        return this.isFormCategoryDisabled
            ? 'Not used for this dimension'
            : (this.formCategoryOptions.length > 1 ? 'No category' : 'No categories defined yet');
    }

    // Categories section (only dimensions that use categories)
    get canManageCategories() {
        return this.activeDimension !== 'Subject' && !NO_CATEGORY_DIMENSIONS.includes(this.activeDimension);
    }

    // Tag table layout: the Category column only exists for dimensions that use categories.
    get labelColumnStyle() {
        return this.canManageCategories ? 'width:16%' : 'width:22%';
    }

    get tooltipColumnStyle() {
        return this.canManageCategories ? 'width:16%' : 'width:28%';
    }

    get emptyRowColspan() {
        return 6 + (this.isContextTab ? 1 : 0) + (this.canManageCategories ? 1 : 0);
    }

    get categoriesToggleLabel() {
        return this.showCategories ? 'Hide Categories' : 'Categories';
    }

    get showCategoriesPanel() {
        return this.showCategories && this.canManageCategories;
    }

    get activeCategories() {
        return this.categories
            .filter(c => c.dimension === this.activeDimension)
            .map(c => ({
                ...c,
                hasDescription: Boolean(c.description && c.description.trim()),
                tagCount: c.tagCount || 0
            }));
    }

    get hasNoCategories() {
        return this.activeCategories.length === 0;
    }

    get categoryModalTitle() {
        return this.categoryForm.id ? 'Edit Category' : 'New Category';
    }

    get isEditingExisting() {
        return Boolean(this.form.id);
    }

    get modalTitle() {
        return this.isEditingExisting ? 'Edit Content Tag' : 'New Content Tag';
    }

    get filteredSubjects() {
        const q = (this.searchTerm || '').trim().toLowerCase();
        return this.subjects
            .filter(s => this.showInactive || s.isActive)
            .filter(s => !q || (s.name || '').toLowerCase().includes(q))
            .map(s => ({
                ...s,
                statusLabel: s.isActive ? 'Active' : 'Inactive',
                rowClass: s.isActive ? '' : 'ct-inactive-row'
            }));
    }

    get hasNoSubjects() {
        return this.filteredSubjects.length === 0;
    }

    get filteredTags() {
        const q = (this.searchTerm || '').trim().toLowerCase();
        return this.tags
            .filter(t => t.dimension === this.activeDimension)
            .filter(t => this.showInactive || t.isActive)
            .filter(t => {
                if (!q) return true;
                return [t.name, t.code, t.externalKey, t.category, t.subGroup, t.description, t.tooltip]
                    .some(v => (v || '').toLowerCase().includes(q));
            })
            .map(t => ({
                ...t,
                hasDescription: Boolean(t.description && t.description.trim()),
                hasCategoryDescription: Boolean(t.categoryDescription && t.categoryDescription.trim()),
                hasTooltip: Boolean(t.tooltip && t.tooltip.trim()),
                statusLabel: t.isActive ? 'Active' : 'Inactive',
                toggleLabel: t.isActive ? 'Deactivate' : 'Activate',
                rowClass: t.isActive ? '' : 'ct-inactive-row'
            }));
    }

    get hasNoTags() {
        return this.filteredTags.length === 0;
    }

    handleDimensionActive(event) {
        this.activeDimension = event.target.value;
    }

    handleSearchChange(event) {
        this.searchTerm = event.target.value;
    }

    handleShowInactiveChange(event) {
        this.showInactive = event.target.checked;
    }

    handleNewTag() {
        this.form = {
            id: null,
            name: '',
            code: '',
            externalKey: '',
            dimension: this.isSubjectTab ? 'Formality Tone' : this.activeDimension,
            subGroup: this.activeDimension === 'Context' ? 'Lifestyle' : '',
            categoryId: null,
            description: '',
            tooltip: '',
            displayOrder: null,
            isActive: true
        };
        this.isModalOpen = true;
    }

    handleEditTag(event) {
        const id = event.currentTarget.dataset.id;
        const found = this.tags.find(t => t.id === id);
        if (!found) return;
        // Category is chosen by id only (legacy free-text category/description are not edited here).
        // eslint-disable-next-line no-unused-vars
        const { category, categoryDescription, ...rest } = found;
        this.form = { ...rest };
        this.isModalOpen = true;
    }

    handleCloseModal() {
        this.isModalOpen = false;
    }

    handleFormChange(event) {
        const field = event.target.name;
        this.form = { ...this.form, [field]: event.target.value };
        if (field === 'dimension') {
            // categories are per dimension; clear when switching or when the dimension has none
            this.form = { ...this.form, categoryId: null };
        }
    }

    handleCategoryChange(event) {
        this.form = { ...this.form, categoryId: event.detail.value || null };
    }

    handleToggleCategories() {
        this.showCategories = !this.showCategories;
    }

    handleNewCategory() {
        this.categoryForm = { id: null, dimension: this.activeDimension, name: '', description: '' };
        this.isCategoryModalOpen = true;
    }

    handleEditCategory(event) {
        const found = this.categories.find(c => c.id === event.currentTarget.dataset.id);
        if (!found) return;
        this.categoryForm = { id: found.id, dimension: found.dimension, name: found.name, description: found.description || '' };
        this.isCategoryModalOpen = true;
    }

    handleCloseCategoryModal() {
        this.isCategoryModalOpen = false;
    }

    handleCategoryFormChange(event) {
        this.categoryForm = { ...this.categoryForm, [event.target.name]: event.target.value };
    }

    async handleSaveCategory() {
        this.isCategorySaving = true;
        try {
            await saveCategory({
                id: this.categoryForm.id,
                dimension: this.categoryForm.dimension,
                name: this.categoryForm.name,
                description: this.categoryForm.description
            });
            this.isCategoryModalOpen = false;
            this.showToast('Saved', 'Category saved.', 'success');
            await this.loadData();
        } catch (err) {
            this.showToast('Save failed', this.extractError(err), 'error');
        } finally {
            this.isCategorySaving = false;
        }
    }

    async handleDeleteCategory(event) {
        const id = event.currentTarget.dataset.id;
        const found = this.categories.find(c => c.id === id);
        if (!found) return;
        // eslint-disable-next-line no-alert
        if (!window.confirm(`Delete category "${found.name}"?`)) return;
        this.isLoading = true;
        try {
            await deleteCategory({ id });
            this.showToast('Deleted', 'Category deleted.', 'success');
            await this.loadData();
        } catch (err) {
            this.showToast('Delete failed', this.extractError(err), 'error');
        } finally {
            this.isLoading = false;
        }
    }

    handleFormCheckboxChange(event) {
        const field = event.target.name;
        this.form = { ...this.form, [field]: event.target.checked };
    }

    async handleSaveTag() {
        this.isSaving = true;
        try {
            await saveTag({ input: this.form });
            this.isModalOpen = false;
            this.showToast('Saved', 'Content tag saved.', 'success');
            await this.loadData();
        } catch (err) {
            this.showToast('Save failed', this.extractError(err), 'error');
        } finally {
            this.isSaving = false;
        }
    }

    async handleToggleActive(event) {
        const id = event.currentTarget.dataset.id;
        const found = this.tags.find(t => t.id === id);
        if (!found) return;
        this.isLoading = true;
        try {
            await toggleTagActive({ recordId: id, isActive: !found.isActive });
            this.showToast('Updated', `Tag ${!found.isActive ? 'activated' : 'deactivated'}.`, 'success');
            await this.loadData();
        } catch (err) {
            this.showToast('Update failed', this.extractError(err), 'error');
        } finally {
            this.isLoading = false;
        }
    }

    extractError(err) {
        return err?.body?.message || err?.message || 'Unknown error';
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}