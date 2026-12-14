#!/usr/bin/env bash
# Pre-deploy Dominik Machowiak overwrite check against target Salesforce org.
# Usage:
#   scripts/check-dominik-last-modified.sh [alias] [LwcName1,LwcName2] [ApexClass1,ApexClass2]
# Exit 0 = safe, exit 2 = Dominik-owned components found (do not deploy).
set -euo pipefail
ORG="${1:-sandbox}"
# Defaults cover Marketing Dictionary + Copy Center hotspots. Always override with the
# exact deploy set. Known Dominik-owned (do not deploy without explicit approval):
#   LWC marketingDictionaryContentTaggingTab
#   Apex CcTagDictionaryRest*, Offer*, CcMirrorService
LWCS="${2:-marketingDictionaryApp,marketingDictionaryChannelTab,marketingDictionaryOfferTab,marketingDictionaryContentTaggingTab,agentforceCampaignWizard,copyCockpit}"
APEX="${3:-MarketingDictionaryManagerController,MarketingDictionaryController,PersonFilterCountController,Data360PersonFilterService,CopyCockpitController,CcMessageLifecycleService,CcTagDictionaryRest,OfferController}"

export PATH="/home/ubuntu/.npm-global/bin:${PATH}"

lwc_in=$(python3 -c 'import sys; print(",".join("'\''"+n+"'\''" for n in sys.argv[1].split(",") if n.strip()))' "$LWCS")
apex_in=$(python3 -c 'import sys; print(",".join("'\''"+n+"'\''" for n in sys.argv[1].split(",") if n.strip()))' "$APEX")

tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

echo "Org: $ORG"
echo "Checking LightningComponentBundle LastModifiedBy..."
sf data query --target-org "$ORG" --use-tooling-api --query \
  "SELECT DeveloperName, LastModifiedBy.Name, LastModifiedDate FROM LightningComponentBundle WHERE DeveloperName IN ($lwc_in) ORDER BY DeveloperName" \
  --json > "$tmpdir/lwc.json"

echo "Checking ApexClass LastModifiedBy..."
sf data query --target-org "$ORG" --use-tooling-api --query \
  "SELECT Name, LastModifiedBy.Name, LastModifiedDate FROM ApexClass WHERE Name IN ($apex_in) ORDER BY Name" \
  --json > "$tmpdir/apex.json"

python3 - "$tmpdir/lwc.json" "$tmpdir/apex.json" <<'PY'
import json, sys

hits = []

def load(path):
    with open(path) as f:
        data = json.load(f)
    if data.get('status') not in (0, None) and 'result' not in data:
        raise SystemExit(f'Query failed for {path}: {data}')
    return data.get('result', {}).get('records', [])

for r in load(sys.argv[1]):
    by = (r.get('LastModifiedBy') or {}).get('Name') or ''
    print(f"  LWC {r.get('DeveloperName')}: {by} @ {r.get('LastModifiedDate')}")
    if 'dominik' in by.lower() or 'machowiak' in by.lower():
        hits.append(('LWC', r.get('DeveloperName'), by))

for r in load(sys.argv[2]):
    by = (r.get('LastModifiedBy') or {}).get('Name') or ''
    print(f"  Apex {r.get('Name')}: {by} @ {r.get('LastModifiedDate')}")
    if 'dominik' in by.lower() or 'machowiak' in by.lower():
        hits.append(('Apex', r.get('Name'), by))

if hits:
    print('\nBLOCK: Dominik-owned components in deploy set:')
    for kind, name, by in hits:
        print(f'  - {kind} {name} (LastModifiedBy={by})')
    sys.exit(2)

print('\nOK: no Dominik Machowiak LastModifiedBy on checked components.')
PY
