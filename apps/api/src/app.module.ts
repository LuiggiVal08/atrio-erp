import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';

import { AuditModule } from './common/audit/audit.module';
import { AuthFoundationModule } from './common/auth/auth.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { TenantScopeMiddleware } from './common/middleware/tenant-scope.middleware';
import { AIProvidersModule } from './core/ai-providers/infrastructure/ai-providers.module';
import { BusinessPartnersModule } from './core/business-partners/infrastructure/business-partners.module';
import { BullQueueModule } from './infrastructure/bull/bull.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { WebSocketModule } from './infrastructure/websocket/websocket.module';
import { AnalyticsModule } from './modules/analytics/infrastructure/analytics.module';
import { AuthModule } from './modules/auth/infrastructure/auth.module';
import { CashPaymentsModule } from './modules/cash-payments/cash-payments.module';
import { ClientVendorModule } from './modules/client-vendor/client-vendor.module';
import { ContactModule } from './modules/contact/contact.module';
import { DocumentModule } from './modules/document-engine/infrastructure/document.module';
import { EmployeeModule } from './modules/employee/infrastructure/employee.module';
import { EmploymentModule } from './modules/employment/infrastructure/employment.module';
import { FiscalModule } from './modules/fiscal/fiscal.module';
import { GeoModule } from './modules/geo/geo.module';
import { HealthModule } from './modules/health/infrastructure/health.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { InvoiceIngestionModule } from './modules/invoice-ingestion/invoice-ingestion.module';
import { LocalizationModule } from './modules/localization/localization.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrganizationModule } from './modules/organization/infrastructure/organization.module';
import { PayrollModule } from './modules/payroll/infrastructure/payroll.module';
import { PosModule } from './modules/pos/pos.module';
import { ProductionModule } from './modules/production/production.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';
import { RbacModule } from './modules/rbac/infrastructure/rbac.module';
import { ReportsModule } from './modules/reports/infrastructure/reports.module';
import { SalesModule } from './modules/sales/sales.module';
import { ServicesModule } from './modules/services/services.module';
import { TenantModule } from './modules/tenant/infrastructure/tenant.module';
import { UserModule } from './modules/user/infrastructure/user.module';

@Module({
  imports: [
    BullQueueModule,
    DatabaseModule,
    RedisModule,
    AIProvidersModule,
    WebSocketModule,
    AuthFoundationModule,
    AuditModule,
    TenantModule,
    AuthModule,
    RbacModule,
    UserModule,
    EmployeeModule,
    OrganizationModule,
    EmploymentModule,
    PayrollModule,
    DocumentModule,
    InventoryModule,
    ProductionModule,
    BusinessPartnersModule,
    ClientVendorModule,
    LocalizationModule,
    CashPaymentsModule,
    SalesModule,
    PosModule,
    PurchasingModule,
    InvoiceIngestionModule,
    ServicesModule,
    NotificationsModule,
    FiscalModule,
    ReportsModule,
    AnalyticsModule,
    ContactModule,
    MetricsModule,
    HealthModule,
    GeoModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantScopeMiddleware).forRoutes('*');
  }
}
