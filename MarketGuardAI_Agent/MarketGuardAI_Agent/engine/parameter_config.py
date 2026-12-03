"""
Central configuration for MarketGuard AI.
Thresholds are prototype defaults transcribed from the user's planning table,
not legal thresholds and not proof of anti-competitive conduct.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class CoordinationConfig:
    window_days: int = 3
    min_sellers: int = 3
    min_price_increase_pct: float = 5.0
    max_time_difference_days: int = 2


@dataclass(frozen=True)
class PriceSimilarityConfig:
    max_cv_pct: float = 1.0


@dataclass(frozen=True)
class HighPriceRetentionConfig:
    window_days: int = 60
    max_cv_pct: float = 1.0
    min_markup_vs_market_pct: float = 10.0


@dataclass(frozen=True)
class RegionalConfig:
    max_regional_cv_pct: float = 1.0


@dataclass(frozen=True)
class OverpricingConfig:
    min_difference_vs_reference_pct: float = 20.0


@dataclass(frozen=True)
class PromotionConfig:
    min_sellers: int = 3
    max_date_difference_days: int = 1


@dataclass(frozen=True)
class FakeDiscountConfig:
    history_days: int = 30
    # A displayed "old price" is suspicious if it is above the observed
    # historical reference price and the current price did not meaningfully fall.
    min_claimed_discount_pct: float = 5.0
    meaningful_price_drop_pct: float = 2.0


@dataclass(frozen=True)
class AppConfig:
    coordination: CoordinationConfig = CoordinationConfig()
    price_similarity: PriceSimilarityConfig = PriceSimilarityConfig()
    high_price_retention: HighPriceRetentionConfig = HighPriceRetentionConfig()
    regional: RegionalConfig = RegionalConfig()
    overpricing: OverpricingConfig = OverpricingConfig()
    promotion: PromotionConfig = PromotionConfig()
    fake_discount: FakeDiscountConfig = FakeDiscountConfig()


CONFIG = AppConfig()
