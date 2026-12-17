import { LightningElement, api } from 'lwc';
import { normalizeBackground, defaultBackground, backgroundImageFromPreset, isHexColor } from 'c/ccTemplateSchema';
import { isolateNativeEvents } from 'c/ccEventGuard';

const SIZE_OPTIONS = ['cover', 'contain', 'auto', '100% auto'].map(value => ({ label: value, value }));
const REPEAT_OPTIONS = ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'].map(value => ({ label: value, value }));
const POSITION_OPTIONS = ['center', 'top', 'bottom', 'left', 'right', 'top center', 'bottom center'].map(value => ({ label: value, value }));

export default class CcBackgroundInput extends LightningElement {
    connectedCallback() {
        isolateNativeEvents(this);
    }

    @api label = 'Background';
    @api disabled = false;
    /** Admin (definition) mode allows custom colors and gradients; marketers pick presets unless none exist. */
    @api allowCustom = false;
    /** Background kinds the template binds ('color', 'gradient', 'image'); null offers all. */
    @api modes = null;
    sizeOptions = SIZE_OPTIONS;
    repeatOptions = REPEAT_OPTIONS;
    positionOptions = POSITION_OPTIONS;
    _value = defaultBackground();
    _presets = { colors: [], gradients: [], images: [], allowCustom: { color: false, gradient: false, image: false } };

    @api
    get value() {
        return this._value;
    }
    set value(next) {
        this._value = normalizeBackground(next || defaultBackground());
    }

    @api
    get presets() {
        return this._presets;
    }
    set presets(next) {
        this._presets = {
            colors: next?.colors || [],
            gradients: next?.gradients || [],
            images: next?.images || [],
            allowCustom: {
                color: !!next?.allowCustom?.color,
                gradient: !!next?.allowCustom?.gradient,
                image: !!next?.allowCustom?.image
            }
        };
    }

    get modeOptions() {
        const options = [{ label: 'None', value: 'none' }];
        const allowed = kind => (this.modes ? this.modes.includes(kind) : true);
        if (allowed('color') && (this.modes || this.allowCustom || this._presets.colors.length)) options.push({ label: 'Color', value: 'color' });
        if (allowed('gradient') && (this.modes || this.allowCustom || this._presets.gradients.length)) options.push({ label: 'Gradient', value: 'gradient' });
        if (allowed('image')) options.push({ label: 'Image', value: 'image' });
        return options;
    }

    get mode() {
        return this._value.mode;
    }

    get isColor() {
        return this.mode === 'color';
    }

    get isGradient() {
        return this.mode === 'gradient';
    }

    get isImage() {
        return this.mode === 'image';
    }

    get colorPresetOptions() {
        return this._presets.colors.map(preset => ({ label: `${preset.label} (${preset.hex})`, value: preset.id }));
    }

    get gradientPresetOptions() {
        return this._presets.gradients.map(preset => ({ label: preset.label, value: preset.id }));
    }

    get hasColorPresets() {
        return this._presets.colors.length > 0;
    }

    get hasGradientPresets() {
        return this._presets.gradients.length > 0;
    }

    get hasImagePresets() {
        return this._presets.images.length > 0;
    }

    get imagePresetOptions() {
        return this._presets.images.map(preset => ({ label: preset.label, value: preset.id }));
    }

    get allowCustomColor() {
        return this.allowCustom || !!this._presets.allowCustom?.color;
    }

    get allowCustomGradient() {
        return this.allowCustom || !!this._presets.allowCustom?.gradient;
    }

    get allowCustomImage() {
        return this.allowCustom || !!this._presets.allowCustom?.image;
    }

    get showCustomColor() {
        return this.allowCustomColor || !this.hasColorPresets;
    }

    get showCustomGradient() {
        return this.allowCustomGradient || !this.hasGradientPresets;
    }

    get showCustomImage() {
        return this.allowCustomImage || !this.hasImagePresets;
    }

    get colorSwatches() {
        return this._presets.colors.map(preset => ({
            ...preset,
            style: `background:${preset.hex}`,
            className: `cc-bg__swatch${this._value.colorPresetId === preset.id ? ' cc-bg__swatch_selected' : ''}`
        }));
    }

    get gradientPreviewStyle() {
        const preset = this._presets.gradients.find(item => item.id === this._value.gradientPresetId);
        const css = preset?.css || this._value.gradient?.css;
        return css ? `background-image:${css}` : '';
    }

    get desktopImage() {
        return this._value.image.desktop;
    }

    get mobileImage() {
        return this._value.image.mobile;
    }

    get mobileInherits() {
        return this._value.image.mobile.inheritFromDesktop !== false;
    }

    get darkImage() {
        return this._value.image.dark;
    }

    get darkDesktopImage() {
        return this._value.image.dark.desktop;
    }

    get darkMobileImage() {
        return this._value.image.dark.mobile;
    }

    get hasDarkImage() {
        return this._value.image.dark.inheritFromLight === false;
    }

    get darkMobileInherits() {
        return this._value.image.dark.mobile.inheritFromDesktop !== false;
    }

    get showDarkMobileImage() {
        return this.hasDarkImage && !this.darkMobileInherits;
    }

    get showMobileImage() {
        return !this.mobileInherits;
    }

    get customColor() {
        return this._value.color || '';
    }

    get gradientCss() {
        return this._value.gradient?.css || '';
    }

    get gradientFallback() {
        return this._value.gradient?.fallbackColor || '';
    }

    get imageFallback() {
        return this._value.image.fallbackColor || '';
    }

    update(mutator) {
        const next = JSON.parse(JSON.stringify(this._value));
        mutator(next);
        this._value = normalizeBackground(next);
        this.dispatchEvent(new CustomEvent('change', { detail: { value: this._value } }));
    }

    handleMode(event) {
        const mode = event.detail.value;
        this.update(next => {
            next.mode = mode;
            if (mode === 'color' && !next.colorPresetId && this._presets.colors[0] && !this.allowCustom) next.colorPresetId = this._presets.colors[0].id;
            if (mode === 'gradient' && !next.gradientPresetId && this._presets.gradients[0] && !this.allowCustom) next.gradientPresetId = this._presets.gradients[0].id;
        });
    }

    handleSwatch(event) {
        const id = event.currentTarget.dataset.id;
        this.update(next => {
            next.colorPresetId = id;
            next.color = null;
        });
    }

    handleColorPreset(event) {
        this.update(next => {
            next.colorPresetId = event.detail.value;
            next.color = null;
        });
    }

    handleCustomColor(event) {
        const color = (event.target.value || '').trim();
        this.update(next => {
            next.color = isHexColor(color) ? color : null;
            if (next.color) next.colorPresetId = null;
        });
    }

    handleImagePreset(event) {
        const preset = this._presets.images.find(item => item.id === event.detail.value);
        if (!preset) return;
        this.update(next => {
            next.imagePresetId = preset.id;
            next.image = backgroundImageFromPreset(preset);
        });
    }

    handleGradientPreset(event) {
        this.update(next => {
            next.gradientPresetId = event.detail.value;
        });
    }

    handleGradientCss(event) {
        const css = event.target.value;
        this.update(next => {
            next.gradient.css = css || null;
            next.gradientPresetId = null;
        });
    }

    handleGradientFallback(event) {
        const color = (event.target.value || '').trim();
        this.update(next => {
            next.gradient.fallbackColor = isHexColor(color) ? color : null;
        });
    }

    handleImageFallback(event) {
        const color = (event.target.value || '').trim();
        this.update(next => {
            next.image.fallbackColor = isHexColor(color) ? color : '#ffffff';
        });
    }

    /** data-device is 'desktop', 'mobile', 'dark.desktop' or 'dark.mobile'. */
    imageAt(image, path) {
        return path.split('.').reduce((node, key) => node[key], image);
    }

    handleImageSource(event) {
        const path = event.target.dataset.device;
        const value = event.detail.value;
        this.update(next => {
            const target = this.imageAt(next.image, path);
            Object.assign(target, { source: value.source, url: value.url, contentId: value.contentId });
        });
    }

    handleImageOption(event) {
        const { device, option } = event.target.dataset;
        const value = event.detail.value;
        this.update(next => {
            this.imageAt(next.image, device)[option] = value;
        });
    }

    handleDarkImage(event) {
        const enabled = event.target.checked;
        this.update(next => {
            next.image.dark.inheritFromLight = !enabled;
        });
    }

    handleDarkMobileInherit(event) {
        const inherit = event.target.checked;
        this.update(next => {
            next.image.dark.mobile.inheritFromDesktop = inherit;
        });
    }

    handleMobileInherit(event) {
        const inherit = event.target.checked;
        this.update(next => {
            next.image.mobile.inheritFromDesktop = inherit;
        });
    }
}