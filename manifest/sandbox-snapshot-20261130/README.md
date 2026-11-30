# Sandbox snapshot 2026-11-30

`package.xml` is the scoped retrieve used to reset `force-app` to the state of the
`unicredit-sandbox--nonprod` sandbox.

Scope: Apex, triggers, Visualforce, Aura, LWC, Flows, FlexiPages, tabs, apps, quick actions,
permission sets, custom metadata, credentials, remote sites, labels and static resources,
plus every custom object (`__c`, `__mdt`) with its fields, layouts, list views, record types,
validation rules, web links and compact layouts, and the custom fields of Account, Campaign,
Contact, Product2, CampaignMember and AccountContactRelation.

Left out on purpose: Data Cloud objects and streams, Experience Cloud site files, standard apps and
quick actions, Salesforce-owned permission sets, auto-generated Flow versions, managed-package
(et4ae5) items, reports, dashboards, Settings and Profiles. `MCE_Settings.Default` has its
`Client_Secret__c` blanked.
