public class MarketingCloudRedirectSyncQueueable implements Queueable, Database.AllowsCallouts {
    public void execute(QueueableContext context) {
        MarketingCloudBannerRedirectSync.reconcileAll();
    }
}
