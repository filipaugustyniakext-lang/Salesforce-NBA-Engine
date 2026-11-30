/**
 * Server side of the Marketing Dictionary "Calculations" section and of the
 * calculation setup on family attributes.
 */
public with sharing class OfferCalculationController {

    public static final Set<String> NUMERIC_TYPES = new Set<String>{ 'Number', 'Decimal', 'Currency', 'Percent', 'Days', 'Months' };
    public static final Set<String> VALUE_MAP_TYPES = new Set<String>{ 'Picklist', 'Checkbox' };

    public class BandRow {
        @AuraEnabled public String key;
        @AuraEnabled public Decimal lower;
        @AuraEnabled public Decimal upper;
        @AuraEnabled public Boolean lowerInclusive;
        @AuraEnabled public Boolean upperInclusive;
        @AuraEnabled public Decimal score;
    }

    /** What the Try it panel shows: the strength, the formula result it came from and the band that matched. */
    public class PreviewResult {
        @AuraEnabled public Decimal strength;
        @AuraEnabled public Decimal result;
        /** Zero based position in the band list the result fell into. Null when no band matched or there are no bands. */
        @AuraEnabled public Integer bandIndex;
        /** 'above' or 'below' when the result was past the outer bands and took the top or bottom band; otherwise null. */
        @AuraEnabled public String edge;
    }

    public class CalculationView {
        @AuraEnabled public Id id;
        @AuraEnabled public String name;
        @AuraEnabled public String description;
        @AuraEnabled public String calculationType;
        @AuraEnabled public String formula;
        @AuraEnabled public Boolean isActive;
        @AuraEnabled public List<String> placeholders = new List<String>();
        @AuraEnabled public Boolean usesValue = false;
        @AuraEnabled public List<BandRow> bands = new List<BandRow>();
        @AuraEnabled public List<String> usedBy = new List<String>();
    }

    public class RuleCalculationView {
        @AuraEnabled public Id ruleId;
        @AuraEnabled public Id attributeId;
        @AuraEnabled public Id familyId;
        @AuraEnabled public Id calculationId;
        @AuraEnabled public String inputs;
    }

    public class FormulaCheck {
        @AuraEnabled public Boolean ok = true;
        @AuraEnabled public String message;
        /** The formula is valid but probably not what was meant. The admin can still save it. */
        @AuraEnabled public String warning;
        @AuraEnabled public List<String> placeholders = new List<String>();
        @AuraEnabled public Boolean usesValue = false;
    }

    /** One family attribute as the dictionary is about to save it. */
    public class FamilyItem {
        public String label;
        public String attributeType;
        public Boolean impacts;
        public Id calculationId;
        public Map<String, Object> inputs;
        public Id attributeId;
        /** Option to strength typed on a picklist or checkbox attribute. Null when the attribute uses a template. */
        public Map<String, Object> valueScores;
    }

    @AuraEnabled
    public static List<CalculationView> getCalculations() {
        Map<Id, CalculationView> byId = new Map<Id, CalculationView>();
        List<CalculationView> out = new List<CalculationView>();
        for (Offer_Attribute_Calculation__c c : [
            SELECT Id, Name, Description__c, Calculation_Type__c, Formula__c, Is_Active__c,
                   (SELECT Value_Key__c, Lower_Bound__c, Upper_Bound__c, Lower_Inclusive__c, Upper_Inclusive__c, Score__c
                    FROM Bands__r ORDER BY Sort_Order__c ASC NULLS LAST, Name ASC)
            FROM Offer_Attribute_Calculation__c
            ORDER BY Name ASC
            LIMIT 500
        ]) {
            CalculationView v = new CalculationView();
            v.id = c.Id;
            v.name = c.Name;
            v.description = c.Description__c;
            v.calculationType = c.Calculation_Type__c;
            v.formula = c.Formula__c;
            v.isActive = c.Is_Active__c;
            if (c.Calculation_Type__c != OfferAttractivenessCalculator.TYPE_VALUE_MAP) {
                v.placeholders = OfferFormula.placeholders(c.Formula__c);
                v.usesValue = OfferFormula.usesValue(c.Formula__c);
            }
            for (Offer_Calculation_Band__c b : c.Bands__r) {
                BandRow r = new BandRow();
                r.key = b.Value_Key__c;
                r.lower = b.Lower_Bound__c;
                r.upper = b.Upper_Bound__c;
                r.lowerInclusive = b.Lower_Inclusive__c;
                r.upperInclusive = b.Upper_Inclusive__c;
                r.score = b.Score__c;
                v.bands.add(r);
            }
            byId.put(c.Id, v);
            out.add(v);
        }
        for (Offer_Attribute_Rule__c rule : [
            SELECT Calculation__c, Product_Family__r.Name, Offer_Attribute__r.Name
            FROM Offer_Attribute_Rule__c
            WHERE Calculation__c IN :byId.keySet()
            ORDER BY Product_Family__r.Name, Offer_Attribute__r.Name
        ]) {
            byId.get(rule.Calculation__c).usedBy.add(rule.Product_Family__r.Name + ' · ' + rule.Offer_Attribute__r.Name);
        }
        return out;
    }

    @AuraEnabled
    public static List<RuleCalculationView> getRuleCalculations() {
        List<RuleCalculationView> out = new List<RuleCalculationView>();
        for (Offer_Attribute_Rule__c rule : [
            SELECT Id, Offer_Attribute__c, Product_Family__c, Calculation__c, Calculation_Inputs__c
            FROM Offer_Attribute_Rule__c
            LIMIT 5000
        ]) {
            RuleCalculationView v = new RuleCalculationView();
            v.ruleId = rule.Id;
            v.attributeId = rule.Offer_Attribute__c;
            v.familyId = rule.Product_Family__c;
            v.calculationId = rule.Calculation__c;
            v.inputs = rule.Calculation_Inputs__c;
            out.add(v);
        }
        return out;
    }

    @AuraEnabled
    public static FormulaCheck checkFormula(String formula, String calculationType) {
        FormulaCheck res = new FormulaCheck();
        if (calculationType == OfferAttractivenessCalculator.TYPE_BANDS && String.isBlank(formula)) {
            // Bands on their own: the band lookup uses {Value} directly.
            res.usesValue = true;
            return res;
        }
        try {
            OfferFormula.parse(formula);
            res.placeholders = OfferFormula.placeholders(formula);
            res.usesValue = OfferFormula.usesValue(formula);
            if (calculationType == OfferAttractivenessCalculator.TYPE_FORMULA) {
                String negative = alwaysNegative(formula, null);
                if (negative != null) {
                    res.ok = false;
                    res.message = 'This formula ' + negative;
                } else {
                    res.warning = narrowRange(formula, null);
                }
            }
        } catch (OfferFormula.FormulaException e) {
            res.ok = false;
            res.message = e.getMessage();
        }
        return res;
    }

    /** Strength for a test value, so an admin can try a template before saving it. */
    @AuraEnabled
    public static Decimal previewCalculation(String calculationType, String formula, String bandsJson, Map<String, Decimal> vars) {
        return previewRows(calculationType, formula, parseBands(bandsJson), vars);
    }

    public static Decimal previewRows(String calculationType, String formula, List<BandRow> bands, Map<String, Decimal> vars) {
        return previewDetailRows(calculationType, formula, bands, vars).strength;
    }

    /** Same as previewCalculation, plus the formula result and which band it fell into. */
    @AuraEnabled
    public static PreviewResult previewDetails(String calculationType, String formula, String bandsJson, Map<String, Decimal> vars) {
        return previewDetailRows(calculationType, formula, parseBands(bandsJson), vars);
    }

    public static PreviewResult previewDetailRows(String calculationType, String formula, List<BandRow> bands, Map<String, Decimal> vars) {
        PreviewResult out = new PreviewResult();
        try {
            Decimal result = OfferFormula.parse(storedFormula(calculationType, formula)).evaluate(vars);
            out.result = result.setScale(4, System.RoundingMode.HALF_UP);
            Decimal strength = result;
            if (calculationType == OfferAttractivenessCalculator.TYPE_BANDS) {
                strength = 0;
                List<Offer_Calculation_Band__c> records = toBands(bands, null);
                Integer position = OfferAttractivenessCalculator.bandPosition(result, records);
                if (position >= 0) {
                    Offer_Calculation_Band__c matched = records[position];
                    out.bandIndex = position;
                    strength = matched.Score__c;
                    if (!OfferAttractivenessCalculator.bandContains(result, matched)) {
                        // Beyond the outer bands: the nearest outer band applies.
                        out.edge = matched.Upper_Bound__c != null && result >= matched.Upper_Bound__c ? 'above' : 'below';
                    }
                }
            }
            out.strength = OfferAttractivenessCalculator.clamp(strength).setScale(4, System.RoundingMode.HALF_UP);
            return out;
        } catch (OfferFormula.FormulaException e) {
            throw fail(e.getMessage());
        }
    }

    @AuraEnabled
    public static Id saveCalculation(Offer_Attribute_Calculation__c calculation, String bandsJson) {
        return saveRows(calculation, parseBands(bandsJson));
    }

    /** A bands calculation can leave the formula blank: the bands then match {Value} itself, so it is stored as {Value}. */
    public static String storedFormula(String calculationType, String formula) {
        if (calculationType == OfferAttractivenessCalculator.TYPE_BANDS && String.isBlank(formula)) return '{Value}';
        return formula;
    }

    public static Id saveRows(Offer_Attribute_Calculation__c calculation, List<BandRow> bands) {
        if (calculation == null) throw fail('Nothing to save.');
        calculation.Formula__c = storedFormula(calculation.Calculation_Type__c, calculation.Formula__c);
        List<String> errors = calculationErrors(calculation, bands);
        if (!errors.isEmpty()) throw fail(String.join(errors, ' '));
        if (calculation.Calculation_Type__c == OfferAttractivenessCalculator.TYPE_VALUE_MAP) {
            calculation.Formula__c = null;
        }
        try {
            upsert calculation;
            delete [SELECT Id FROM Offer_Calculation_Band__c WHERE Calculation__c = :calculation.Id];
            if (calculation.Calculation_Type__c != OfferAttractivenessCalculator.TYPE_FORMULA) {
                insert toBands(bands, calculation.Id);
            }
        } catch (DmlException e) {
            throw fail(e.getDmlMessage(0));
        }
        return calculation.Id;
    }

    @AuraEnabled
    public static void deleteCalculation(Id calculationId) {
        List<String> users = new List<String>();
        for (Offer_Attribute_Rule__c rule : [
            SELECT Product_Family__r.Name, Offer_Attribute__r.Name
            FROM Offer_Attribute_Rule__c WHERE Calculation__c = :calculationId
        ]) {
            users.add(rule.Product_Family__r.Name + ' · ' + rule.Offer_Attribute__r.Name);
        }
        if (!users.isEmpty()) {
            throw fail('This calculation is still used by ' + String.join(users, ', ') + '. Pick another calculation for those attributes first.');
        }
        try {
            delete new Offer_Attribute_Calculation__c(Id = calculationId);
        } catch (DmlException e) {
            throw fail(e.getDmlMessage(0));
        }
    }

    /**
     * Copies a calculation and its bands under the name "<name>_Copy" ("_Copy2", "_Copy3" ... if that is taken).
     * The copy is not attached to any family attribute, so it starts out unused.
     */
    @AuraEnabled
    public static Id duplicateCalculation(Id calculationId) {
        List<Offer_Attribute_Calculation__c> sources = [
            SELECT Name, Description__c, Calculation_Type__c, Formula__c, Is_Active__c,
                   (SELECT Value_Key__c, Lower_Bound__c, Upper_Bound__c, Lower_Inclusive__c, Upper_Inclusive__c, Score__c, Sort_Order__c
                    FROM Bands__r ORDER BY Sort_Order__c ASC NULLS LAST, Name ASC)
            FROM Offer_Attribute_Calculation__c WHERE Id = :calculationId
        ];
        if (sources.isEmpty()) throw fail('That calculation no longer exists. Reload the page and try again.');
        Offer_Attribute_Calculation__c source = sources[0];

        Set<String> taken = new Set<String>();
        String namePrefix = source.Name.left(60).replace('%', '\\%').replace('_', '\\_') + '%';
        for (Offer_Attribute_Calculation__c other : [
            SELECT Name FROM Offer_Attribute_Calculation__c WHERE Name LIKE :namePrefix LIMIT 2000
        ]) {
            taken.add(other.Name.toLowerCase());
        }
        String copyName;
        for (Integer n = 1; n < 1000 && copyName == null; n++) {
            String suffix = n == 1 ? '_Copy' : '_Copy' + n;
            String candidate = source.Name.left(80 - suffix.length()) + suffix;
            if (!taken.contains(candidate.toLowerCase())) copyName = candidate;
        }
        if (copyName == null) throw fail('Too many copies of this calculation already exist. Rename one first.');

        Offer_Attribute_Calculation__c copy = new Offer_Attribute_Calculation__c(
            Name = copyName,
            Description__c = source.Description__c,
            Calculation_Type__c = source.Calculation_Type__c,
            Formula__c = source.Formula__c,
            Is_Active__c = source.Is_Active__c
        );
        List<Offer_Calculation_Band__c> bands = new List<Offer_Calculation_Band__c>();
        try {
            insert copy;
            for (Offer_Calculation_Band__c b : source.Bands__r) {
                Offer_Calculation_Band__c clone = b.clone(false, true, false, false);
                clone.Calculation__c = copy.Id;
                bands.add(clone);
            }
            insert bands;
        } catch (DmlException e) {
            throw fail(e.getDmlMessage(0));
        }
        return copy.Id;
    }

    /** Checks a family's attributes before anything is saved. Returns one message per problem. */
    @AuraEnabled
    public static List<String> checkFamilyCalculations(String itemsJson) {
        return familyErrors(parseItems(itemsJson));
    }

    public static List<String> calculationErrors(Offer_Attribute_Calculation__c calc, List<BandRow> bands) {
        List<String> errors = new List<String>();
        if (String.isBlank(calc.Name)) errors.add('Give the calculation a name.');
        String type = calc.Calculation_Type__c;
        if (type != OfferAttractivenessCalculator.TYPE_FORMULA && type != OfferAttractivenessCalculator.TYPE_BANDS
                && type != OfferAttractivenessCalculator.TYPE_VALUE_MAP) {
            errors.add('Pick a calculation type.');
            return errors;
        }
        if (type != OfferAttractivenessCalculator.TYPE_VALUE_MAP) {
            try {
                OfferFormula.parse(calc.Formula__c);
            } catch (OfferFormula.FormulaException e) {
                errors.add('Formula: ' + e.getMessage());
            }
        }
        if (type == OfferAttractivenessCalculator.TYPE_FORMULA && errors.isEmpty()) {
            String negative = alwaysNegative(calc.Formula__c, null);
            if (negative != null) errors.add('This formula ' + negative);
        }
        if (type == OfferAttractivenessCalculator.TYPE_BANDS) {
            if (bands == null || bands.isEmpty()) errors.add('Add at least one band row.');
            Integer i = 1;
            for (BandRow b : bands == null ? new List<BandRow>() : bands) {
                if (b.score == null || b.score < 0 || b.score > 1) errors.add('Band row ' + i + ': strength must be between 0 and 1.');
                if (b.lower != null && b.upper != null && b.lower > b.upper) errors.add('Band row ' + i + ': From is above To.');
                i++;
            }
        }
        if (type == OfferAttractivenessCalculator.TYPE_VALUE_MAP) {
            if (bands == null || bands.isEmpty()) errors.add('Add at least one value with its strength.');
            Set<String> keys = new Set<String>();
            for (BandRow b : bands == null ? new List<BandRow>() : bands) {
                String key = b.key == null ? '' : b.key.trim();
                if (String.isBlank(key)) errors.add('Every value row needs a value.');
                else if (!keys.add(key.toLowerCase())) errors.add('Value "' + key + '" is listed twice.');
                if (b.score == null || b.score < 0 || b.score > 1) errors.add('Strength for "' + key + '" must be between 0 and 1.');
            }
        }
        if (calc.Id != null) {
            Offer_Attribute_Calculation__c old = [SELECT Calculation_Type__c FROM Offer_Attribute_Calculation__c WHERE Id = :calc.Id];
            List<Offer_Attribute_Rule__c> users = [
                SELECT Calculation_Inputs__c, Product_Family__r.Name, Offer_Attribute__r.Name
                FROM Offer_Attribute_Rule__c WHERE Calculation__c = :calc.Id
            ];
            Boolean wasMap = old.Calculation_Type__c == OfferAttractivenessCalculator.TYPE_VALUE_MAP;
            Boolean isMap = type == OfferAttractivenessCalculator.TYPE_VALUE_MAP;
            if (!users.isEmpty() && wasMap != isMap) {
                errors.add('This calculation is in use, so it cannot switch between Value Map and a formula type.');
            } else if (!isMap && errors.isEmpty()) {
                for (Offer_Attribute_Rule__c rule : users) {
                    Map<String, Object> inputs = OfferAttractivenessCalculator.parseInputs(rule.Calculation_Inputs__c);
                    List<String> missing = new List<String>();
                    for (String p : OfferFormula.placeholders(calc.Formula__c)) {
                        if (!hasInput(inputs, p)) missing.add('{' + p + '}');
                    }
                    if (!missing.isEmpty()) {
                        errors.add(rule.Product_Family__r.Name + ' · ' + rule.Offer_Attribute__r.Name
                            + ' uses this calculation and has no input for ' + String.join(missing, ', ') + '.');
                    } else if (type == OfferAttractivenessCalculator.TYPE_FORMULA) {
                        String negative = alwaysNegative(calc.Formula__c, knownInputs(inputs));
                        if (negative != null) {
                            errors.add(rule.Product_Family__r.Name + ' · ' + rule.Offer_Attribute__r.Name
                                + ' uses this calculation and with its inputs the formula ' + negative);
                        }
                    }
                }
            }
        }
        return errors;
    }

    public static List<String> familyErrors(List<FamilyItem> items) {
        List<String> errors = new List<String>();
        Map<Id, Offer_Attribute_Calculation__c> calcs = calculationsFor(items);
        for (FamilyItem item : items) {
            if (item.impacts != true) continue;
            String label = String.isBlank(item.label) ? 'An attribute' : item.label;
            Boolean numeric = NUMERIC_TYPES.contains(item.attributeType);
            Boolean mapped = VALUE_MAP_TYPES.contains(item.attributeType);
            if (!numeric && !mapped) {
                errors.add(label + ': a ' + (String.isBlank(item.attributeType) ? 'typeless' : item.attributeType)
                    + ' attribute cannot impact attractiveness.');
                continue;
            }
            if (mapped && item.valueScores != null) {
                errors.addAll(optionScoreErrors(label, item.valueScores));
                continue;
            }
            Offer_Attribute_Calculation__c calc = item.calculationId == null ? null : calcs.get(item.calculationId);
            if (calc == null) {
                errors.add(label + (mapped ? ': give every option a score.' : ': pick a calculation.'));
                continue;
            }
            Boolean calcIsMap = calc.Calculation_Type__c == OfferAttractivenessCalculator.TYPE_VALUE_MAP;
            if (numeric && calcIsMap) {
                errors.add(label + ': ' + calc.Name + ' is a Value Map, which only fits Picklist and Checkbox attributes.');
                continue;
            }
            if (mapped && !calcIsMap) {
                errors.add(label + ': ' + calc.Name + ' is a formula, which only fits Number, Currency and Percent attributes.');
                continue;
            }
            if (calcIsMap) continue;
            List<String> missing = new List<String>();
            for (String p : OfferFormula.placeholders(calc.Formula__c)) {
                if (!hasInput(item.inputs, p)) missing.add('{' + p + '}');
            }
            if (!missing.isEmpty()) {
                errors.add(label + ': fill ' + String.join(missing, ', ') + ' for ' + calc.Name + '.');
            } else if (calc.Calculation_Type__c == OfferAttractivenessCalculator.TYPE_FORMULA) {
                String negative = alwaysNegative(calc.Formula__c, knownInputs(item.inputs));
                if (negative != null) errors.add(label + ': ' + calc.Name + ' ' + negative + ' Change the inputs.');
            }
        }
        return errors;
    }

    /** A scored picklist needs at least one option, and every option a strength from 0 to 1. */
    public static List<String> optionScoreErrors(String label, Map<String, Object> scores) {
        List<String> errors = new List<String>();
        if (scores.isEmpty()) {
            errors.add(label + ': add at least one option with its score.');
            return errors;
        }
        for (String option : scores.keySet()) {
            Decimal score = OfferAttractivenessCalculator.toDecimal(scores.get(option));
            if (String.isBlank(option)) {
                errors.add(label + ': every option needs a name.');
            } else if (score == null || score < 0 || score > 1) {
                errors.add(label + ': the score for "' + option + '" must be between 0 and 1.');
            }
        }
        return errors;
    }

    private static final List<Decimal> SAMPLE_VALUES = new List<Decimal>{ 0.5, 1, 2, 10, 100, 1000, 100000 };
    private static final List<Decimal> FEW_SAMPLE_VALUES = new List<Decimal>{ 1, 10, 1000 };

    /**
     * Tries a formula over a spread of positive numbers for {Value} and for every placeholder
     * that is not fixed. Returns a message when no sample gives a result of 0 or more, so the
     * formula would score 0 for every offer. Returns null otherwise, including when it cannot tell.
     */
    public static String alwaysNegative(String formula, Map<String, Decimal> fixed) {
        OfferFormula parsed;
        try {
            parsed = OfferFormula.parse(formula);
        } catch (OfferFormula.FormulaException e) {
            return null;
        }
        Map<String, Decimal> fixedLower = new Map<String, Decimal>();
        if (fixed != null) {
            for (String k : fixed.keySet()) {
                if (k != null && fixed.get(k) != null) fixedLower.put(k.trim().toLowerCase(), fixed.get(k));
            }
        }
        List<String> free = new List<String>();
        List<String> names = OfferFormula.placeholders(formula);
        if (OfferFormula.usesValue(formula)) names.add(OfferFormula.VALUE_PLACEHOLDER);
        for (String n : names) {
            if (!fixedLower.containsKey(n.toLowerCase())) free.add(n);
        }
        if (free.size() > 5) return null;
        List<Decimal> samples = free.size() > 3 ? FEW_SAMPLE_VALUES : SAMPLE_VALUES;
        Integer combos = 1;
        for (Integer i = 0; i < free.size(); i++) combos *= samples.size();

        Integer worked = 0;
        Decimal example = null;
        for (Integer c = 0; c < combos; c++) {
            Map<String, Decimal> vars = fixedLower.clone();
            Integer rest = c;
            String sampleText = '';
            for (String name : free) {
                Decimal v = samples[Math.mod(rest, samples.size())];
                rest = rest / samples.size();
                vars.put(name.toLowerCase(), v);
                sampleText += (sampleText == '' ? '' : ', ') + '{' + name + '} = ' + v;
            }
            Decimal result;
            try {
                result = parsed.evaluate(vars);
            } catch (OfferFormula.FormulaException e) {
                continue;
            }
            if (result >= 0) return null;
            worked++;
            if (example == null) example = result;
        }
        if (worked == 0) return null;
        return 'gives a negative result for every value it was tried with (for example '
            + example.setScale(4, System.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
            + '), so it would always score 0.';
    }

    private static final List<Decimal> VALUE_SWEEP = new List<Decimal>{ 0.5, 1, 2, 10, 50, 100, 1000, 10000, 100000 };

    /**
     * A formula strength is capped to 0..1, so a formula such as {Value} - 120 or {Value} - {x} turns into an
     * on/off switch: 0 below the threshold and 1 above it. This sweeps {Value} over a spread of numbers for
     * every combination of the other placeholders and warns when no combination keeps the result strictly between
     * 0 and 1 for at least two of them. Returns null when the formula looks graded or when it cannot tell.
     */
    public static String narrowRange(String formula, Map<String, Decimal> fixed) {
        OfferFormula parsed;
        try {
            parsed = OfferFormula.parse(formula);
        } catch (OfferFormula.FormulaException e) {
            return null;
        }
        if (!OfferFormula.usesValue(formula)) return null;
        Map<String, Decimal> fixedLower = new Map<String, Decimal>();
        if (fixed != null) {
            for (String k : fixed.keySet()) {
                if (k != null && fixed.get(k) != null) fixedLower.put(k.trim().toLowerCase(), fixed.get(k));
            }
        }
        List<String> others = new List<String>();
        for (String n : OfferFormula.placeholders(formula)) {
            if (!fixedLower.containsKey(n.toLowerCase())) others.add(n);
        }
        if (others.size() > 3) return null;
        Integer combos = 1;
        for (Integer i = 0; i < others.size(); i++) combos *= SAMPLE_VALUES.size();
        Boolean evaluated = false;
        for (Integer c = 0; c < combos; c++) {
            Map<String, Decimal> vars = fixedLower.clone();
            Integer rest = c;
            for (String name : others) {
                vars.put(name.toLowerCase(), SAMPLE_VALUES[Math.mod(rest, SAMPLE_VALUES.size())]);
                rest = rest / SAMPLE_VALUES.size();
            }
            Integer graded = 0;
            for (Decimal v : VALUE_SWEEP) {
                vars.put(OfferFormula.VALUE_PLACEHOLDER.toLowerCase(), v);
                try {
                    Decimal result = parsed.evaluate(vars);
                    evaluated = true;
                    if (result > 0 && result < 1) graded++;
                } catch (OfferFormula.FormulaException e) {
                    continue;
                }
            }
            if (graded >= 2) return null;
        }
        if (!evaluated) return null;
        return 'This formula only grades a very narrow range of values. Anything outside it is capped to 0 or 1, '
            + 'so it behaves like an on/off switch. For a smooth score use a Min Max style formula such as '
            + '({Value} - {Floor}) / ({Ceiling} - {Floor}), or use Formula with Bands.';
    }

    /** Placeholder values already known from typed numbers and reference values. Attribute inputs stay open. */
    public static Map<String, Decimal> knownInputs(Map<String, Object> inputs) {
        Map<String, Decimal> known = new Map<String, Decimal>();
        if (inputs == null) return known;
        Set<Id> refIds = new Set<Id>();
        Map<String, Id> refByName = new Map<String, Id>();
        for (String name : inputs.keySet()) {
            if (!(inputs.get(name) instanceof Map<String, Object>)) continue;
            Map<String, Object> input = (Map<String, Object>) inputs.get(name);
            String source = input.get('source') == null ? null : String.valueOf(input.get('source'));
            if (source == 'number') {
                Decimal v = OfferAttractivenessCalculator.toDecimal(input.get('value'));
                if (v != null) known.put(name, v);
            } else if (source == 'reference') {
                Id refId = toId(input.get('id'));
                if (refId != null) {
                    refIds.add(refId);
                    refByName.put(name, refId);
                }
            }
        }
        if (!refIds.isEmpty()) {
            Map<Id, Offer_Reference_Value__c> refs = new Map<Id, Offer_Reference_Value__c>([
                SELECT Id, Reference_Value__c FROM Offer_Reference_Value__c WHERE Id IN :refIds
            ]);
            for (String name : refByName.keySet()) {
                Offer_Reference_Value__c ref = refs.get(refByName.get(name));
                if (ref != null && ref.Reference_Value__c != null) known.put(name, ref.Reference_Value__c);
            }
        }
        return known;
    }

    private static Boolean hasInput(Map<String, Object> inputs, String placeholder) {
        if (inputs == null) return false;
        for (String key : inputs.keySet()) {
            if (key == null || !key.trim().equalsIgnoreCase(placeholder)) continue;
            Object raw = inputs.get(key);
            if (!(raw instanceof Map<String, Object>)) return false;
            Map<String, Object> input = (Map<String, Object>) raw;
            String source = input.get('source') == null ? null : String.valueOf(input.get('source'));
            if (source == 'number') return OfferAttractivenessCalculator.toDecimal(input.get('value')) != null;
            if (source == 'reference') return input.get('id') != null && String.isNotBlank(String.valueOf(input.get('id')));
            if (source == 'attribute') return input.get('field') != null && String.isNotBlank(String.valueOf(input.get('field')));
            return false;
        }
        return false;
    }

    private static Map<Id, Offer_Attribute_Calculation__c> calculationsFor(List<FamilyItem> items) {
        Set<Id> ids = new Set<Id>();
        for (FamilyItem item : items) {
            if (item.calculationId != null) ids.add(item.calculationId);
        }
        return new Map<Id, Offer_Attribute_Calculation__c>([
            SELECT Id, Name, Calculation_Type__c, Formula__c FROM Offer_Attribute_Calculation__c WHERE Id IN :ids
        ]);
    }

    private static List<FamilyItem> parseItems(String itemsJson) {
        List<FamilyItem> items = new List<FamilyItem>();
        if (String.isBlank(itemsJson)) return items;
        for (Object raw : (List<Object>) System.JSON.deserializeUntyped(itemsJson)) {
            Map<String, Object> m = (Map<String, Object>) raw;
            FamilyItem item = new FamilyItem();
            item.label = m.get('label') == null ? null : String.valueOf(m.get('label'));
            item.attributeType = m.get('attributeType') == null ? null : String.valueOf(m.get('attributeType'));
            item.impacts = m.get('impacts') == true;
            item.calculationId = toId(m.get('calculationId'));
            item.attributeId = toId(m.get('attributeId'));
            item.inputs = m.get('inputs') instanceof Map<String, Object> ? (Map<String, Object>) m.get('inputs') : new Map<String, Object>();
            item.valueScores = m.get('valueScores') instanceof Map<String, Object> ? (Map<String, Object>) m.get('valueScores') : null;
            items.add(item);
        }
        return items;
    }

    private static Id toId(Object o) {
        if (o == null || String.isBlank(String.valueOf(o))) return null;
        try {
            return Id.valueOf(String.valueOf(o));
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Band and value rows arrive from the browser as one JSON string. Passing List<BandRow> straight through
     * Aura left every row without its strength, so every preview scored 0.
     */
    public static List<BandRow> parseBands(String bandsJson) {
        if (String.isBlank(bandsJson)) return new List<BandRow>();
        try {
            List<BandRow> rows = (List<BandRow>) JSON.deserialize(bandsJson, List<BandRow>.class);
            return rows == null ? new List<BandRow>() : rows;
        } catch (JSONException e) {
            throw fail('The band rows could not be read. Reload the page and try again.');
        }
    }

    private static List<Offer_Calculation_Band__c> toBands(List<BandRow> rows, Id calcId) {
        List<Offer_Calculation_Band__c> out = new List<Offer_Calculation_Band__c>();
        Integer order = 1;
        for (BandRow r : rows == null ? new List<BandRow>() : rows) {
            out.add(new Offer_Calculation_Band__c(
                Calculation__c = calcId,
                Value_Key__c = String.isBlank(r.key) ? null : r.key.trim(),
                Lower_Bound__c = r.lower,
                Upper_Bound__c = r.upper,
                Lower_Inclusive__c = r.lowerInclusive == true,
                Upper_Inclusive__c = r.upperInclusive == true,
                Score__c = r.score,
                Sort_Order__c = order++
            ));
        }
        return out;
    }

    private static AuraHandledException fail(String message) {
        AuraHandledException e = new AuraHandledException(message);
        e.setMessage(message);
        return e;
    }
}
