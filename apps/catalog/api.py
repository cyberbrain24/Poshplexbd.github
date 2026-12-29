import os
import urllib.parse
from typing import List, Dict, Any, Optional
from decimal import Decimal
from django.shortcuts import get_object_or_404
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction, IntegrityError
from django.db.models import Q
from django.utils.text import slugify
from ninja import Router, Schema, File, Form
from ninja.files import UploadedFile
from ninja.errors import HttpError

from apps.catalog.models import Category, ProductAttribute, Product, ProductVariant, Brand, SizeGuideTemplate, CareInstructionsTemplate, ProductImage, Review
from apps.catalog.services import get_cached_category_tree, duplicate_product, import_products_from_csv
from apps.catalog.selectors import get_product_details
from apps.core.api import BearerAuth, enforce_permission, enforce_superuser

router = Router()

# --- Schemas ---

class CategoryTreeSchema(Schema):
    id: int
    name: str
    slug: str
    parent_id: Optional[int] = None
    is_active: Optional[bool] = True
    listing_order: int = 0
    is_highlighted: Optional[bool] = False
    highlight_color: Optional[str] = "#e11d48"
    highlight_label: Optional[str] = ""
    image: Optional[str] = None
    children: List[Any] = []

class BrandSchema(Schema):
    id: int
    name: str
    slug: str
    listing_order: int = 0

class BrandInputSchema(Schema):
    name: str
    slug: str
    listing_order: int = 0

class SizeGuideTableSchema(Schema):
    name: str = "Size Guide"
    headers: List[str]
    rows: List[List[str]]

class SizeGuideTemplateSchema(Schema):
    id: int
    name: str
    headers: List[str]
    rows: List[List[str]]
    tables: Optional[List[SizeGuideTableSchema]] = None

class CareInstructionsTemplateSchema(Schema):
    id: int
    name: str
    instructions: str

class ProductAttributeSchema(Schema):
    id: int
    name: str
    code: str
    type: str
    display_style: str
    choices: List[str]
    choice_metadata: Dict[str, Any]
    listing_order: int

class ProductAttributeCreateSchema(Schema):
    name: str
    code: str
    type: str
    display_style: Optional[str] = "text"
    choices: Optional[List[str]] = []
    choice_metadata: Optional[Dict[str, Any]] = {}
    listing_order: int = 0

# Variant schemas
class VariantInputSchema(Schema):
    id: Optional[int] = None
    sku: str
    purchase_price: Optional[Decimal] = None
    selling_price: Decimal
    is_active: Optional[bool] = True
    attributes: Dict[str, Any] = {}
    image_id: Optional[int] = None
    variant_image_url: Optional[str] = None

class VariantResponseSchema(Schema):
    id: int
    sku: str
    purchase_price: Optional[Decimal] = None
    selling_price: Decimal
    price: Decimal
    is_active: bool
    attributes: Dict[str, Any]
    image_id: Optional[int] = None

# Product schemas
class ProductCreateInputSchema(Schema):
    name: str
    sku: Optional[str] = None
    product_type: str = "simple"
    short_description: Optional[str] = ""
    description: Optional[str] = ""
    is_active: Optional[bool] = True
    is_featured: Optional[bool] = False
    is_sold_out: Optional[bool] = False
    is_glowing: Optional[bool] = None
    glow_color: Optional[str] = None
    badge_text: Optional[str] = None
    listing_order: int = 0
    base_price: Optional[Decimal] = None
    purchase_price: Optional[Decimal] = None
    brand_id: Optional[int] = None
    category_ids: List[int]
    size_guide_template_id: Optional[int] = None
    care_instructions_template_id: Optional[int] = None
    youtube_video_url: Optional[str] = ""
    video_urls: Optional[List[str]] = None
    video_autoplay: Optional[bool] = False
    video_mute: Optional[bool] = True
    variants: List[VariantInputSchema] = []
    attributes: Optional[Dict[str, Any]] = {}
    image_urls: Optional[List[str]] = None
    deleted_image_ids: Optional[List[int]] = None

class ImageResponseSchema(Schema):
    id: int
    url: str
    alt_text: Optional[str] = None
    is_main: bool
    color_tag: Optional[str] = None
    order: int

class ImageUpdateSchema(Schema):
    is_main: Optional[bool] = None
    order: Optional[int] = None

class ProductDetailResponseSchema(Schema):
    id: int
    name: str
    slug: str
    sku: Optional[str]
    product_type: str
    short_description: str
    description: str
    is_active: bool
    is_featured: bool
    is_sold_out: bool = False
    is_glowing: bool = False
    glow_color: Optional[str] = "#e11d48"
    badge_text: Optional[str] = ""
    listing_order: int
    base_price: Optional[Decimal]
    purchase_price: Optional[Decimal] = None
    price: Optional[Decimal] = None
    brand: Optional[BrandSchema]
    categories: List[CategoryTreeSchema]
    variants: List[VariantResponseSchema]
    images: List[ImageResponseSchema]
    size_guide: Optional[Dict[str, Any]] = None
    care_instructions: Optional[str] = ""
    size_guide_template_id: Optional[int] = None
    care_instructions_template_id: Optional[int] = None
    youtube_video_url: Optional[str] = ""
    video_urls: List[str] = []
    video_autoplay: bool
    video_mute: bool
    rating_average: Optional[float] = 0.0
    rating_count: Optional[int] = 0

class PaginatedProductsResponse(Schema):
    count: int
    results: List[ProductDetailResponseSchema]

# --- Admin API Endpoints ---

@router.get("/products", response=PaginatedProductsResponse)
def list_products(
    request, 
    search: Optional[str] = None, 
    category_id: Optional[int] = None, 
    category_slug: Optional[str] = None,
    brand_id: Optional[int] = None, 
    is_active: Optional[bool] = None,
    is_featured: Optional[bool] = None,
    has_costing: Optional[bool] = None,
    page: int = 1,
    limit: int = 10
):
    """List products with advanced filtering, debounced search, costing price status, and pagination."""
    
    # If is_active is not specified, default it to True for public storefront requests.
    # Admin requests (which provide a Bearer token) will bypass this and see all products.
    if is_active is None:
        auth_header = request.META.get('HTTP_AUTHORIZATION', '')
        is_admin = False
        if auth_header.startswith('Bearer '):
            token = auth_header.split(' ')[1]
            try:
                from apps.core.api import decode_jwt_token
                payload = decode_jwt_token(token)
                if payload.get('type') == 'access':
                    is_admin = True
            except Exception:
                pass
        
        if not is_admin:
            is_active = True

    # Generate cache key based on query parameters
    from django.core.cache import cache
    
    cache_key = f"products_list_{search}_{category_id}_{category_slug}_{brand_id}_{is_active}_{is_featured}_{has_costing}_{page}_{limit}"
    cached_data = cache.get(cache_key)
    
    if cached_data:
        return cached_data
        
    qs = Product.objects.prefetch_related('variants', 'images', 'categories').select_related('brand', 'size_guide_template', 'care_instructions_template', 'category').all()
    
    # 1. Search filter (by name or variant SKU) with Fuzzy Match
    if search:
        # Fuzzy matches fallback using RediSearch (Sub-Millisecond Search)
        fuzzy_match_ids = []
        try:
            from apps.catalog.redis_models import ProductDocument
            # Use RediSearch full-text search capability
            search_results = ProductDocument.find(ProductDocument.name % search).all()
            fuzzy_match_ids = [res.product_id for res in search_results]
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.warning(f"RediSearch not available or failed: {e}. Falling back to Django ORM multi-word search.")
            
        if not fuzzy_match_ids:
            import operator
            from functools import reduce
            
            search_terms = search.strip().split()
            term_queries = []
            for term in search_terms:
                term_queries.append(
                    Q(name__icontains=term) | 
                    Q(sku__icontains=term) | 
                    Q(variants__sku__icontains=term)
                )
            
            if term_queries:
                exact_qs = qs.filter(reduce(operator.and_, term_queries))
            else:
                exact_qs = qs.none()
                
            exact_match_ids = list(exact_qs.values_list('id', flat=True))
        else:
            exact_match_ids = []

        matched_ids = set(exact_match_ids + fuzzy_match_ids)
        qs = qs.filter(id__in=matched_ids).distinct()
        
    # 2. Combined filter (AND logic)
    if category_id:
        qs = qs.filter(categories__id=category_id)
    if category_slug:
        clean_slug = category_slug.strip()
        from django.utils.text import slugify
        slugified_param = slugify(clean_slug)
        from apps.catalog.models import Category
        try:
            cat = Category.objects.filter(
                Q(slug__iexact=clean_slug) |
                Q(slug__iexact=category_slug) |
                Q(slug__iexact=slugified_param) |
                Q(name__iexact=clean_slug)
            ).first()
            if not cat:
                raise Category.DoesNotExist()
            child_ids = list(Category.objects.filter(parent=cat).values_list('id', flat=True))
            grandchild_ids = list(Category.objects.filter(parent__id__in=child_ids).values_list('id', flat=True))
            all_cat_ids = [cat.id] + child_ids + grandchild_ids
            qs = qs.filter(categories__id__in=all_cat_ids)
        except Category.DoesNotExist:
            qs = qs.none()
    if brand_id:
        qs = qs.filter(brand_id=brand_id)
    if is_active is not None:
        qs = qs.filter(is_active=is_active)
    if is_featured is not None:
        qs = qs.filter(is_featured=is_featured)

    # Costing price filter:
    # has_costing == True: All variants (or simple product) have purchase_price > 0
    # has_costing == False: Simple product has no purchase_price OR any variant has no purchase_price
    if has_costing is not None:
        from django.db.models import Exists, OuterRef
        from apps.catalog.models import ProductVariant
        
        # Condition where product is missing costing price:
        simple_missing = Q(product_type='simple') & (Q(purchase_price__isnull=True) | Q(purchase_price__lte=0))
        var_has_unpriced = Exists(
            ProductVariant.objects.filter(product=OuterRef('pk'), is_active=True).filter(
                Q(purchase_price__isnull=True) | Q(purchase_price__lte=0)
            )
        )
        var_missing = Q(product_type='variable') & (var_has_unpriced | ~Exists(ProductVariant.objects.filter(product=OuterRef('pk'))))
        missing_costing_q = simple_missing | var_missing

        if has_costing is True:
            # Products with complete costing added
            qs = qs.exclude(missing_costing_q)
        else:
            # Products missing costing price (either main product or any active variant)
            qs = qs.filter(missing_costing_q)
        
    # Hide products that belong to inactive categories
    qs = qs.exclude(categories__is_active=False).distinct()
        
    total_count = qs.count()
    
    # Pagination slicing
    start = (page - 1) * limit
    end = start + limit
    paginated_qs = qs.order_by('listing_order', '-created_at')[start:end]
    
    results = [get_product_details(product=p) for p in paginated_qs]
    
    response_data = {"count": total_count, "results": results}
    # Cache for 1 hour (3600 seconds)
    cache.set(cache_key, response_data, 3600)
    
    return response_data

def resolve_image_content(url_or_filename: str):
    """
    Attempts to read image bytes locally if the file is in the central media library (MediaAsset).
    Otherwise, downloads it via requests if it's a remote URL.
    Returns a tuple of (filename, file_content_bytes, asset_file) or (None, None, None).
    """
    import os
    import requests
    from apps.core.models import MediaAsset
    
    import urllib.parse
    filename = urllib.parse.unquote(os.path.basename(url_or_filename.split("?")[0]))
    
    # Try by exact file_name matching
    asset = MediaAsset.objects.filter(file_name=filename).first()
    if asset and asset.file:
        return filename, None, asset.file
            
    # Try by containing file path
    if "/media/" in url_or_filename:
        rel_path = url_or_filename.split("/media/")[-1]
        asset = MediaAsset.objects.filter(file__icontains=rel_path).first()
        if asset and asset.file:
            return filename, None, asset.file

    # Fallback to HTTP download
    if url_or_filename.startswith("http"):
        try:
            resp = requests.get(url_or_filename, timeout=10)
            if resp.ok:
                return filename, resp.content, None
        except Exception:
            pass
            
    return None, None, None

def _normalize_video_urls(video_urls: Optional[List[str]], fallback_single: Optional[str] = ""):
    """Clean, trim, and deduplicate ordered video URLs while syncing legacy youtube_video_url."""
    cleaned: List[str] = []
    seen = set()
    if video_urls is not None:
        raw_items = video_urls
    elif fallback_single:
        raw_items = [fallback_single]
    else:
        raw_items = []
    for item in raw_items:
        url = str(item or "").strip()
        if url and url not in seen:
            seen.add(url)
            cleaned.append(url)
    primary = cleaned[0][:255] if cleaned else ""
    return cleaned, primary

@router.post("/products", response=ProductDetailResponseSchema, auth=BearerAuth())
def post_product_endpoint(request, data: ProductCreateInputSchema):
    """Create a new product with optional variants and brand relationships (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    
    from django.utils.text import slugify
    slug = slugify(data.name)
    orig_slug = slug
    counter = 1
    while Product.objects.filter(slug=slug).exists():
        slug = f"{orig_slug}-{counter}"
        counter += 1
        
    try:
        print("INCOMING VARIANTS:", data.variants)
        with transaction.atomic():
            cleaned_video_urls, primary_video_url = _normalize_video_urls(
                getattr(data, 'video_urls', None),
                getattr(data, 'youtube_video_url', ""),
            )
            product = Product.objects.create(
                name=data.name,
                slug=slug,
                sku=data.sku or None,
                product_type=data.product_type,
                short_description=data.short_description,
                description=data.description,
                is_active=data.is_active,
                is_featured=data.is_featured,
                is_sold_out=getattr(data, 'is_sold_out', False) or False,
                is_glowing=bool(getattr(data, 'is_glowing', False)),
                glow_color=(getattr(data, 'glow_color', None) or "#e11d48").strip()[:20] or "#e11d48",
                badge_text=(getattr(data, 'badge_text', None) or "").strip()[:40],
                listing_order=data.listing_order,
                base_price=data.base_price,
                purchase_price=data.purchase_price,
                brand_id=data.brand_id,
                size_guide_template_id=data.size_guide_template_id,
                care_instructions_template_id=data.care_instructions_template_id,
                youtube_video_url=primary_video_url,
                video_urls=cleaned_video_urls,
                video_autoplay=data.video_autoplay,
                video_mute=data.video_mute
            )
            
            # Set categories ManyToMany
            product.categories.set(data.category_ids)
            if data.category_ids:
                product.category = Category.objects.get(id=data.category_ids[0])

            # Create variants and fetch optional image URLs
            for var in data.variants:
                v_obj = ProductVariant.objects.create(
                    product=product,
                    sku=var.sku,
                    purchase_price=var.purchase_price,
                    selling_price=var.selling_price,
                    is_active=var.is_active,
                    attributes=var.attributes,
                    image_id=var.image_id
                )

                if getattr(var, 'variant_image_url', None):
                    try:
                        orig_filename, content, asset_file = resolve_image_content(var.variant_image_url)
                        if asset_file or content:
                            original_filename_no_ext = os.path.splitext(orig_filename)[0]
                            existing_img = None
                            for pi in product.images.all():
                                pi_filename = os.path.basename(pi.image.name)
                                pi_filename_no_ext = os.path.splitext(pi_filename)[0]
                                if pi_filename_no_ext == original_filename_no_ext:
                                    existing_img = pi
                                    break
                            
                            if existing_img:
                                v_obj.image_id = existing_img.id
                                v_obj.save(update_fields=['image_id'])
                            else:
                                if asset_file:
                                    img_obj = ProductImage.objects.create(
                                        product=product,
                                        alt_text=f"Variant {var.sku}",
                                        is_main=False,
                                        order=99,
                                        image=asset_file
                                    )
                                else:
                                    if not orig_filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
                                        orig_filename += ".jpg"
                                        
                                    img_obj = ProductImage.objects.create(
                                        product=product,
                                        alt_text=f"Variant {var.sku}",
                                        is_main=False,
                                        order=99
                                    )
                                    img_obj.image.save(orig_filename, ContentFile(content), save=True)
                                    
                                v_obj.image_id = img_obj.id
                                v_obj.save(update_fields=['image_id'])
                    except Exception:
                        pass
                
            # For simple products without explicit variants, initialize the default variant
            if data.product_type == 'simple' and not data.variants:
                ProductVariant.objects.create(
                    product=product,
                    sku=product.sku or f"PROD-{product.id}",
                    purchase_price=product.purchase_price,
                    selling_price=product.base_price or Decimal('0.00'),
                    is_active=product.is_active,
                    attributes={}
                )

            # Handle base product image_urls download
            if getattr(data, 'image_urls', None):
                for idx, img_url in enumerate(data.image_urls):
                    if not img_url:
                        continue
                    try:
                        orig_filename, content, asset_file = resolve_image_content(img_url)
                        if asset_file or content:
                            original_filename_no_ext = os.path.splitext(orig_filename)[0]
                            existing_img = None
                            for pi in product.images.all():
                                pi_filename = os.path.basename(pi.image.name)
                                pi_filename_no_ext = os.path.splitext(pi_filename)[0]
                                if pi_filename_no_ext == original_filename_no_ext:
                                    existing_img = pi
                                    break
                            
                            if existing_img:
                                existing_img.is_main = (idx == 0)
                                existing_img.order = idx
                                existing_img.save(update_fields=['is_main', 'order'])
                                continue

                            if asset_file:
                                ProductImage.objects.create(
                                    product=product,
                                    alt_text=product.name,
                                    is_main=(idx == 0),
                                    order=idx,
                                    image=asset_file
                                )
                            else:
                                if not orig_filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
                                    orig_filename += ".jpg"
                                
                                img_obj = ProductImage.objects.create(
                                    product=product,
                                    alt_text=product.name,
                                    is_main=(idx == 0),
                                    order=idx
                                )
                                img_obj.image.save(orig_filename, ContentFile(content), save=True)
                    except Exception:
                        pass

            # Perform product save at the end to run full validation with variants created
            product.save()
            
            from django.core.cache import cache
            if hasattr(cache, 'delete_pattern'):
                cache.delete_pattern("products_list_*")
            else:
                cache.clear()
                
            return get_product_details(product.slug)
    except ValidationError as ve:
        raise HttpError(400, ve.messages[0] if hasattr(ve, 'messages') else str(ve))
    except Exception as e:
        raise HttpError(400, str(e))

class ToggleSoldOutSchema(Schema):
    is_sold_out: bool

class ToggleFeaturedSchema(Schema):
    is_featured: bool

class ReorderFeaturedItemSchema(Schema):
    id: int
    order: int

class ReorderFeaturedSchema(Schema):
    items: List[ReorderFeaturedItemSchema]

@router.patch("/products/{product_id}/sold-out", auth=BearerAuth())
def toggle_product_sold_out(request, product_id: int, data: ToggleSoldOutSchema):
    """Instantly toggle sold out status for a product (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    product = get_object_or_404(Product, id=product_id)
    product.is_sold_out = data.is_sold_out
    product.save(update_fields=['is_sold_out', 'updated_at'])

    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()

    return {"success": True, "id": product.id, "is_sold_out": product.is_sold_out}

@router.patch("/products/{product_id}/featured", auth=BearerAuth())
def toggle_product_featured(request, product_id: int, data: ToggleFeaturedSchema):
    """Instantly toggle featured status for a product (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    product = get_object_or_404(Product, id=product_id)
    product.is_featured = data.is_featured
    product.save(update_fields=['is_featured', 'updated_at'])

    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()

    return {"success": True, "id": product.id, "is_featured": product.is_featured}

@router.post("/products/reorder-featured", auth=BearerAuth())
@router.post("/products/reorder-featured/", auth=BearerAuth())
def reorder_featured_products(request, data: ReorderFeaturedSchema):
    """Update display order (listing_order) for featured products (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")

    with transaction.atomic():
        for item in data.items:
            Product.objects.filter(id=item.id).update(listing_order=item.order)

    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()

    return {"success": True, "updated_count": len(data.items)}

# CSV Import Endpoints

@router.post("/products/bulk-upload", auth=BearerAuth())
@router.post("/products/bulk-upload/", auth=BearerAuth())
def bulk_upload_endpoint(request, file: UploadedFile = File(...)):
    """Import catalog catalog from CSV files with validation logs (Super Admin only)."""
    enforce_superuser(request)
    try:
        file_content = file.read().decode('utf-8')
        
        # Simple default column mapping
        column_mapping = {
            "name": "Product Name",
            "sku": "SKU",
            "product_type": "Product Type",
            "short_description": "Short Description",
            "description": "Description",
            "base_price": "Base Price",
            "category": "Category",
            "brand": "Brand",
            "variant_sku": "Variant SKU",
            "variant_price": "Variant Price",
            "variant_size": "Variant Size",
            "variant_color": "Variant Color"
        }
        
        report = import_products_from_csv(file_content, column_mapping)
        return report
    except Exception as e:
        raise HttpError(400, f"Spreadsheet import error: {str(e)}")

@router.put("/products/{slug}", response=ProductDetailResponseSchema, auth=BearerAuth())
def update_product_endpoint(request, slug: str, data: ProductCreateInputSchema):
    """Edit product details and variant options while preserving order histories (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    if slug.isdigit():
        product = get_object_or_404(Product, id=int(slug))
    else:
        product = get_object_or_404(Product, slug=slug)
    
    try:
        with transaction.atomic():
            product.name = data.name
            product.sku = data.sku or product.sku
            product.product_type = data.product_type
            product.short_description = data.short_description
            product.description = data.description
            product.is_active = data.is_active
            product.is_featured = data.is_featured
            if hasattr(data, 'is_sold_out') and data.is_sold_out is not None:
                product.is_sold_out = data.is_sold_out
            if hasattr(data, 'is_glowing') and data.is_glowing is not None:
                product.is_glowing = bool(data.is_glowing)
            if hasattr(data, 'glow_color') and data.glow_color is not None:
                product.glow_color = (data.glow_color or "#e11d48").strip()[:20] or "#e11d48"
            if hasattr(data, 'badge_text') and data.badge_text is not None:
                product.badge_text = (data.badge_text or "").strip()[:40]
            product.listing_order = data.listing_order
            product.base_price = data.base_price
            product.purchase_price = data.purchase_price
            product.brand_id = data.brand_id
            product.size_guide_template_id = data.size_guide_template_id
            product.care_instructions_template_id = data.care_instructions_template_id
            # Sync multiple video_urls while preserving legacy youtube_video_url compatibility
            if data.video_urls is not None:
                cleaned_video_urls, primary_video_url = _normalize_video_urls(data.video_urls, "")
                product.video_urls = cleaned_video_urls
                product.youtube_video_url = primary_video_url
            else:
                cleaned_video_urls, primary_video_url = _normalize_video_urls(None, data.youtube_video_url)
                product.youtube_video_url = primary_video_url
                if primary_video_url and not product.video_urls:
                    product.video_urls = cleaned_video_urls
            product.video_autoplay = data.video_autoplay
            product.video_mute = data.video_mute
            
            product.categories.set(data.category_ids)
            if data.category_ids:
                product.category = Category.objects.get(id=data.category_ids[0])
            
            # Synchronize variants
            incoming_variant_ids = []
            for var in data.variants:
                if var.id:
                    # Update existing variant
                    v_obj = get_object_or_404(ProductVariant, id=var.id, product=product)
                    v_obj.sku = var.sku
                    v_obj.purchase_price = var.purchase_price
                    v_obj.selling_price = var.selling_price
                    v_obj.is_active = var.is_active
                    v_obj.attributes = var.attributes
                    v_obj.image_id = var.image_id
                    v_obj.save()
                    incoming_variant_ids.append(v_obj.id)
                else:
                    # Create new variant
                    v_obj = ProductVariant.objects.create(
                        product=product,
                        sku=var.sku,
                        purchase_price=var.purchase_price,
                        selling_price=var.selling_price,
                        is_active=var.is_active,
                        attributes=var.attributes,
                        image_id=var.image_id
                    )
                    incoming_variant_ids.append(v_obj.id)

                if getattr(var, 'variant_image_url', None):
                    try:
                        filename = urllib.parse.unquote(os.path.basename(var.variant_image_url.split("?")[0]))
                        filename_no_ext = os.path.splitext(filename)[0]
                        
                        existing_img = None
                        for pi in product.images.all():
                            pi_filename = os.path.basename(pi.image.name)
                            pi_filename_no_ext = os.path.splitext(pi_filename)[0]
                            if pi_filename_no_ext == filename_no_ext or (filename_no_ext.isdigit() and pi.id == int(filename_no_ext)):
                                existing_img = pi
                                break
                                
                        if existing_img:
                            v_obj.image_id = existing_img.id
                            v_obj.save(update_fields=['image_id'])
                        else:
                            orig_filename, content, asset_file = resolve_image_content(var.variant_image_url)
                            if asset_file or content:
                                if asset_file:
                                    img_obj = ProductImage.objects.create(
                                        product=product,
                                        alt_text=f"Variant {var.sku}",
                                        is_main=False,
                                        order=99,
                                        image=asset_file
                                    )
                                else:
                                    if not orig_filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
                                        orig_filename += ".jpg"
                                        
                                    img_obj = ProductImage.objects.create(
                                        product=product,
                                        alt_text=f"Variant {var.sku}",
                                        is_main=False,
                                        order=99
                                    )
                                    img_obj.image.save(orig_filename, ContentFile(content), save=True)
                                    
                                v_obj.image_id = img_obj.id
                                v_obj.save(update_fields=['image_id'])
                    except Exception:
                        pass
                    
            if data.product_type == 'simple':
                # For simple products, maintain a single default variant synced with base_price and purchase_price
                default_var = product.variants.first()
                if default_var:
                    default_var.sku = data.sku or product.sku or default_var.sku or f"PROD-{product.id}"
                    default_var.selling_price = data.base_price or Decimal('0.00')
                    default_var.purchase_price = data.purchase_price
                    default_var.is_active = data.is_active
                    default_var.save()
                    product.variants.exclude(id=default_var.id).delete()
                else:
                    ProductVariant.objects.create(
                        product=product,
                        sku=data.sku or product.sku or f"PROD-{product.id}",
                        selling_price=data.base_price or Decimal('0.00'),
                        purchase_price=data.purchase_price,
                        is_active=data.is_active,
                        attributes={}
                    )
            else:
                # Strict clean: Hard delete any variants not in input as requested by user
                product.variants.exclude(id__in=incoming_variant_ids).delete()
            
            # Explicitly delete any images marked for deletion by admin
            if getattr(data, 'deleted_image_ids', None):
                for del_id in data.deleted_image_ids:
                    del_img = ProductImage.objects.filter(id=del_id, product=product).first()
                    if del_img:
                        ProductVariant.objects.filter(product=product, image=del_img).update(image=None)
                        ProductVariant.objects.filter(product=product, image_id=del_id).update(image_id=None)
                        del_img.delete()

            # Handle base product image_urls download & sync
            if getattr(data, 'image_urls', None) is not None:
                keep_image_ids = []
                for idx, img_url in enumerate(data.image_urls):
                    if not img_url:
                        continue
                    
                    filename = urllib.parse.unquote(os.path.basename(img_url.split("?")[0]))
                    filename_no_ext = os.path.splitext(filename)[0]
                    
                    existing_img = None
                    for pi in product.images.all():
                        pi_filename = os.path.basename(pi.image.name)
                        pi_filename_no_ext = os.path.splitext(pi_filename)[0]
                        if pi_filename_no_ext == filename_no_ext or (filename_no_ext.isdigit() and pi.id == int(filename_no_ext)):
                            existing_img = pi
                            break
                            
                    if existing_img:
                        existing_img.is_main = (idx == 0)
                        existing_img.order = idx
                        existing_img.save(update_fields=['is_main', 'order'])
                        keep_image_ids.append(existing_img.id)
                        continue
                        
                    try:
                        orig_filename, content, asset_file = resolve_image_content(img_url)
                        if asset_file or content:
                            if asset_file:
                                img_obj = ProductImage.objects.create(
                                    product=product,
                                    alt_text=product.name,
                                    is_main=(idx == 0),
                                    order=idx,
                                    image=asset_file
                                )
                            else:
                                if not orig_filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
                                    orig_filename += ".jpg"
                                
                                img_obj = ProductImage.objects.create(
                                    product=product,
                                    alt_text=product.name,
                                    is_main=(idx == 0),
                                    order=idx
                                )
                                img_obj.image.save(orig_filename, ContentFile(content), save=True)
                            
                            keep_image_ids.append(img_obj.id)
                    except Exception:
                        pass
                
                # Sync: Delete product images that are no longer in the list explicitly to trigger file cleanup
                for old_img in product.images.exclude(id__in=keep_image_ids):
                    old_img.delete()

            # Ensure at least one image is marked as main if images remain
            if product.images.exists() and not product.images.filter(is_main=True).exists():
                first_img = product.images.order_by('order', 'id').first()
                if first_img:
                    first_img.is_main = True
                    first_img.save(update_fields=['is_main'])

            # Save product at the end to trigger model clean check on active variants
            product.save()
            
            from django.core.cache import cache
            if hasattr(cache, 'delete_pattern'):
                cache.delete_pattern("products_list_*")
            else:
                cache.clear()
                
            return get_product_details(product.slug)
    except ValidationError as ve:
        raise HttpError(400, ve.messages[0] if hasattr(ve, 'messages') else str(ve))
    except Exception as e:
        raise HttpError(400, str(e))

@router.delete("/products/{slug}", auth=BearerAuth())
def delete_product_endpoint(request, slug: str):
    """Safely delete product checking order logs and cascading gallery storage files (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    if slug.isdigit():
        product = get_object_or_404(Product, id=int(slug))
    else:
        product = get_object_or_404(Product, slug=slug)
    try:
        product.delete()
        
        from django.core.cache import cache
        if hasattr(cache, 'delete_pattern'):
            cache.delete_pattern("products_list_*")
        else:
            cache.clear()
            
        return {"success": True}
    except ValidationError as ve:
        raise HttpError(400, ve.messages[0] if hasattr(ve, 'messages') else str(ve))

@router.post("/products/{product_id}/duplicate", response=ProductDetailResponseSchema, auth=BearerAuth())
def duplicate_product_endpoint(request, product_id: int):
    """One-click duplicate product into draft Copy (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    try:
        new_prod = duplicate_product(product_id)
        return get_product_details(new_prod.slug)
    except Exception as e:
        raise HttpError(400, str(e))

# Image Upload Gallery Endpoint

@router.post("/products/{product_id}/images", response=ImageResponseSchema, auth=BearerAuth())
def upload_product_image_endpoint(
    request, 
    product_id: int, 
    alt_text: Optional[str] = Form(None), 
    is_main: Optional[bool] = Form(False), 
    color_tag: Optional[str] = Form(None), 
    order: Optional[int] = Form(0),
    file: UploadedFile = File(...)
):
    """Upload product images converting automatically to optimized WebP (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    product = get_object_or_404(Product, id=product_id)
    
    if is_main or not ProductImage.objects.filter(product=product).exists():
        is_main = True
        ProductImage.objects.filter(product=product).update(is_main=False)
        
    img = ProductImage.objects.create(
        product=product,
        image=file,
        alt_text=alt_text,
        is_main=is_main,
        color_tag=color_tag,
        order=order
    )
    url = img.image.url
    if url and not (url.startswith("http://") or url.startswith("https://")):
        base_url = os.environ.get('SITE_BASE_URL', 'https://poshplexbd.com' if not __import__('django.conf').conf.settings.DEBUG else 'http://localhost:8000')
        url = f"{base_url.rstrip('/')}{url}"
        
    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()
        
    return {
        "id": img.id,
        "url": url,
        "alt_text": img.alt_text,
        "is_main": img.is_main,
        "color_tag": img.color_tag,
        "order": img.order
    }

@router.put("/products/{product_id}/images/{image_id}", response=ImageResponseSchema, auth=BearerAuth())
def update_product_image_endpoint(request, product_id: int, image_id: int, data: ImageUpdateSchema):
    """Update existing product image properties like order and is_main."""
    enforce_permission(request, "catalog", "edit_catalog")
    img = get_object_or_404(ProductImage, id=image_id, product_id=product_id)
    
    if data.is_main is not None:
        if data.is_main:
            ProductImage.objects.filter(product_id=product_id).exclude(id=image_id).update(is_main=False)
        img.is_main = data.is_main
    if data.order is not None:
        img.order = data.order
        
    img.save(update_fields=['is_main', 'order'])
    
    url = img.image.url if getattr(img, 'image', None) and getattr(img.image, 'url', None) else ""
    if url and not (url.startswith("http://") or url.startswith("https://")):
        base_url = os.environ.get('SITE_BASE_URL', 'https://poshplexbd.com' if not __import__('django.conf').conf.settings.DEBUG else 'http://localhost:8000')
        url = f"{base_url.rstrip('/')}{url}"
        
    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()
        
    return {
        "id": img.id,
        "url": url,
        "alt_text": img.alt_text,
        "is_main": img.is_main,
        "color_tag": img.color_tag,
        "order": img.order
    }

@router.delete("/products/{product_id}/images/{image_id}", auth=BearerAuth())
def delete_product_image_endpoint(request, product_id: int, image_id: int):
    """Delete a specific product image and purge it from Cloudflare R2 storage (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    product = get_object_or_404(Product, id=product_id)
    img = get_object_or_404(ProductImage, id=image_id, product=product)

    # Detach image from any variants
    ProductVariant.objects.filter(product=product, image=img).update(image=None)
    ProductVariant.objects.filter(product=product, image_id=image_id).update(image_id=None)

    # Calling img.delete() triggers default_storage.delete() which purges the file from Cloudflare R2
    img.delete()

    from django.core.cache import cache
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    else:
        cache.clear()

    return {"success": True, "message": f"Image {image_id} deleted successfully."}

# Category tree endpoint
@router.get("/categories/tree", response=List[CategoryTreeSchema])
def view_category_tree(request, admin: bool = False):
    """Retrieve the cached category tree structure."""
    return get_cached_category_tree(include_inactive=admin)

# Attributes endpoints
@router.post("/attributes", response=ProductAttributeSchema, auth=BearerAuth())
def create_attribute(request, data: ProductAttributeCreateSchema):
    """Define a dynamic product attribute (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    if ProductAttribute.objects.filter(code=data.code).exists():
        raise HttpError(400, f"Attribute with code '{data.code}' already exists.")
        
    attr = ProductAttribute.objects.create(
        name=data.name,
        code=data.code,
        type=data.type,
        display_style=data.display_style or 'text',
        choices=data.choices or [],
        choice_metadata=data.choice_metadata or {},
        listing_order=data.listing_order
    )
    return attr

@router.put("/attributes/{attribute_id}", response=ProductAttributeSchema, auth=BearerAuth())
def update_attribute(request, attribute_id: int, data: ProductAttributeCreateSchema):
    """Update an existing product attribute (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    attr = get_object_or_404(ProductAttribute, id=attribute_id)
    if ProductAttribute.objects.filter(code=data.code).exclude(id=attribute_id).exists():
        raise HttpError(400, f"Attribute with code '{data.code}' already exists.")
        
    attr.name = data.name
    attr.code = data.code
    attr.type = data.type
    attr.display_style = data.display_style or 'text'
    attr.choices = data.choices or []
    attr.choice_metadata = data.choice_metadata or {}
    attr.listing_order = data.listing_order
    attr.save()
    return attr

@router.delete("/attributes/{attribute_id}", auth=BearerAuth())
def delete_attribute(request, attribute_id: int):
    """Delete a product attribute (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    attr = get_object_or_404(ProductAttribute, id=attribute_id)
    try:
        attr.delete()
        return {"success": True}
    except ValidationError as ve:
        raise HttpError(400, ve.messages[0] if hasattr(ve, 'messages') else str(ve))

@router.get("/attributes", response=List[ProductAttributeSchema])
def list_attributes(request):
    """List all custom attributes configurations."""
    return list(ProductAttribute.objects.all())

# Brands and Templates Helper Endpoints

@router.get("/brands", response=List[BrandSchema])
def list_brands(request):
    """List all active catalog brands."""
    return list(Brand.objects.all())

@router.post("/brands", response=BrandSchema, auth=BearerAuth())
def create_brand_endpoint(request, data: BrandInputSchema):
    """Create a new brand identifier (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    brand, created = Brand.objects.get_or_create(name=data.name, defaults={"slug": data.slug, "listing_order": data.listing_order})
    if not created:
        brand.slug = data.slug
        brand.listing_order = data.listing_order
        brand.save()
    return brand

@router.get("/templates/size", response=List[SizeGuideTemplateSchema])
def list_size_templates(request):
    """List size guide content blocks templates."""
    return list(SizeGuideTemplate.objects.all())

@router.get("/templates/care", response=List[CareInstructionsTemplateSchema])
def list_care_templates(request):
    """List care instructions content blocks templates."""
    return list(CareInstructionsTemplate.objects.all())

# --- Additional CRUD Endpoints ---

class CategoryInputSchema(Schema):
    name: str
    slug: Optional[str] = ""
    parent_id: Optional[int] = None
    is_active: Optional[bool] = True
    listing_order: int = 0
    is_highlighted: Optional[bool] = None
    highlight_color: Optional[str] = None
    highlight_label: Optional[str] = None

class CategoryReorderItemSchema(Schema):
    id: int
    parent_id: Optional[int] = None
    listing_order: int

class CategoryReorderSchema(Schema):
    items: List[CategoryReorderItemSchema]

@router.post("/categories/reorder", auth=BearerAuth())
@router.post("/categories/reorder/", auth=BearerAuth())
def reorder_categories(request, data: CategoryReorderSchema):
    """
    Batch update category ordering and parent-child hierarchy from drag-and-drop tree.
    Protected by RBAC 'edit_catalog' permission.
    """
    enforce_permission(request, "catalog", "edit_catalog")
    with transaction.atomic():
        for item in data.items:
            Category.objects.filter(id=item.id).update(
                parent_id=item.parent_id,
                listing_order=item.listing_order
            )
    # Invalidate cached category tree hierarchies and product listings
    from apps.catalog.services import cache
    cache.delete("category_tree")
    cache.delete("category_tree_all")
    if hasattr(cache, 'delete_pattern'):
        cache.delete_pattern("products_list_*")
    return {"success": True, "updated_count": len(data.items)}

@router.post("/categories", auth=BearerAuth())
def create_category(request, data: CategoryInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    name_clean = data.name.strip()
    slug_raw = (data.slug or data.name).strip()
    slug = slugify(slug_raw) if slug_raw else slugify(name_clean)
    try:
        cat = Category.objects.create(
            name=name_clean,
            slug=slug,
            parent_id=data.parent_id,
            is_active=data.is_active,
            listing_order=data.listing_order,
            is_highlighted=bool(data.is_highlighted),
            highlight_color=(data.highlight_color or "#e11d48").strip()[:20] or "#e11d48",
            highlight_label=(data.highlight_label or "").strip()[:32],
        )
        from apps.catalog.services import cache
        cache.delete("category_tree")
        cache.delete("category_tree_all")
        return {"id": cat.id}
    except (ValidationError, IntegrityError) as e:
        msg = e.message if hasattr(e, "message") else str(e)
        raise HttpError(400, msg)
    except Exception as e:
        raise HttpError(400, str(e))

@router.put("/categories/{cat_id}", auth=BearerAuth())
def update_category(request, cat_id: int, data: CategoryInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    cat = get_object_or_404(Category, id=cat_id)
    if data.parent_id and data.parent_id == cat.id:
        raise HttpError(400, "A category cannot be its own parent.")
    name_clean = data.name.strip()
    slug_raw = (data.slug or data.name).strip()
    slug = slugify(slug_raw) if slug_raw else slugify(name_clean)
    try:
        cat.name = name_clean
        cat.slug = slug
        cat.parent_id = data.parent_id
        cat.is_active = data.is_active
        cat.listing_order = data.listing_order
        if data.is_highlighted is not None:
            cat.is_highlighted = bool(data.is_highlighted)
        if data.highlight_color is not None:
            cat.highlight_color = (data.highlight_color or "#e11d48").strip()[:20] or "#e11d48"
        if data.highlight_label is not None:
            cat.highlight_label = (data.highlight_label or "").strip()[:32]
        cat.save()
        from apps.catalog.services import cache
        cache.delete("category_tree")
        cache.delete("category_tree_all")
        return {"success": True}
    except (ValidationError, IntegrityError) as e:
        msg = e.message if hasattr(e, "message") else str(e)
        raise HttpError(400, msg)
    except Exception as e:
        raise HttpError(400, str(e))

@router.delete("/categories/{cat_id}", auth=BearerAuth())
def delete_category(request, cat_id: int):
    enforce_permission(request, "catalog", "edit_catalog")
    cat = get_object_or_404(Category, id=cat_id)
    try:
        cat.delete()
        from apps.catalog.services import cache
        cache.delete("category_tree")
        cache.delete("category_tree_all")
        return {"success": True}
    except (ValidationError, IntegrityError) as e:
        msg = e.message if hasattr(e, "message") else str(e)
        raise HttpError(400, msg)
    except Exception as e:
        raise HttpError(400, str(e))

@router.post("/categories/{cat_id}/image", auth=BearerAuth())
def upload_category_image(request, cat_id: int, file: UploadedFile = File(...)):
    enforce_permission(request, "catalog", "edit_catalog")
    cat = get_object_or_404(Category, id=cat_id)
    if cat.image:
        cat.image.delete(save=False)
    cat.image.save(file.name, file)
    from apps.catalog.services import cache
    cache.delete("category_tree")
    import os
    base_url = os.environ.get('SITE_BASE_URL', 'https://poshplexbd.com' if not __import__('django.conf').conf.settings.DEBUG else 'http://localhost:8000')
    url = cat.image.url
    if url and not (url.startswith("http://") or url.startswith("https://")):
        url = f"{base_url.rstrip('/')}{url}"
    
    return {"success": True, "url": url}


@router.put("/brands/{brand_id}", auth=BearerAuth())
def update_brand(request, brand_id: int, data: BrandInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    brand = get_object_or_404(Brand, id=brand_id)
    brand.name = data.name
    brand.slug = data.slug
    brand.listing_order = data.listing_order
    brand.save()
    return {"success": True}

@router.delete("/brands/{brand_id}", auth=BearerAuth())
def delete_brand(request, brand_id: int):
    enforce_permission(request, "catalog", "edit_catalog")
    brand = get_object_or_404(Brand, id=brand_id)
    try:
        brand.delete()
        return {"success": True}
    except (ValidationError, IntegrityError) as e:
        msg = e.message if hasattr(e, "message") else str(e)
        raise HttpError(400, msg)
    except Exception as e:
        raise HttpError(400, str(e))

class SizeGuideInputSchema(Schema):
    name: str
    headers: Optional[List[str]] = None
    rows: Optional[List[List[str]]] = None
    tables: Optional[List[SizeGuideTableSchema]] = None

@router.post("/templates/size", auth=BearerAuth())
def create_size_template(request, data: SizeGuideInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = SizeGuideTemplate.objects.create(
        name=data.name,
        headers=data.headers or [],
        rows=data.rows or [],
        tables=[t.dict() for t in data.tables] if data.tables else []
    )
    return {"id": tpl.id}

@router.put("/templates/size/{tpl_id}", auth=BearerAuth())
def update_size_template(request, tpl_id: int, data: SizeGuideInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = get_object_or_404(SizeGuideTemplate, id=tpl_id)
    tpl.name = data.name
    if data.headers is not None:
        tpl.headers = data.headers
    if data.rows is not None:
        tpl.rows = data.rows
    if data.tables is not None:
        tpl.tables = [t.dict() for t in data.tables]
    tpl.save()
    return {"success": True}

@router.delete("/templates/size/{tpl_id}", auth=BearerAuth())
def delete_size_template(request, tpl_id: int):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = get_object_or_404(SizeGuideTemplate, id=tpl_id)
    tpl.delete()
    return {"success": True}

class CareInputSchema(Schema):
    name: str
    instructions: str

@router.post("/templates/care", auth=BearerAuth())
def create_care_template(request, data: CareInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = CareInstructionsTemplate.objects.create(name=data.name, instructions=data.instructions)
    return {"id": tpl.id}

@router.put("/templates/care/{tpl_id}", auth=BearerAuth())
def update_care_template(request, tpl_id: int, data: CareInputSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = get_object_or_404(CareInstructionsTemplate, id=tpl_id)
    tpl.name = data.name
    tpl.instructions = data.instructions
    tpl.save()
    return {"success": True}

@router.delete("/templates/care/{tpl_id}", auth=BearerAuth())
def delete_care_template(request, tpl_id: int):
    enforce_permission(request, "catalog", "edit_catalog")
    tpl = get_object_or_404(CareInstructionsTemplate, id=tpl_id)
    tpl.delete()
    return {"success": True}

@router.put("/attributes/{attr_id}", auth=BearerAuth())
def update_attribute(request, attr_id: int, data: ProductAttributeCreateSchema):
    enforce_permission(request, "catalog", "edit_catalog")
    attr = get_object_or_404(ProductAttribute, id=attr_id)
    attr.name = data.name
    attr.code = data.code
    attr.type = data.type
    attr.display_style = data.display_style or 'text'
    attr.choices = data.choices or []
    attr.choice_metadata = data.choice_metadata or {}
    attr.listing_order = data.listing_order
    attr.save()
    return {"success": True}

@router.delete("/attributes/{attr_id}", auth=BearerAuth())
def delete_attribute(request, attr_id: int):
    enforce_permission(request, "catalog", "edit_catalog")
    attr = get_object_or_404(ProductAttribute, id=attr_id)
    attr.delete()
    return {"success": True}

# --- Review API Endpoints ---

class ReviewInputSchema(Schema):
    rating: int
    comment: str
    images: Optional[List[str]] = []

class ReviewResponseSchema(Schema):
    id: int
    product_id: int
    product_name: str
    product_slug: str
    username: str
    user_id: int
    customer_phone: Optional[str] = None
    rating: int
    comment: str
    images: List[str]
    is_approved: bool
    is_featured: bool
    listing_order: int
    created_at: str
    updated_at: str

class ReviewModerationSchema(Schema):
    is_approved: Optional[bool] = None
    is_featured: Optional[bool] = None
    listing_order: Optional[int] = None
    comment: Optional[str] = None
    rating: Optional[int] = None
    images: Optional[List[str]] = None

import os
from django.core.files.storage import default_storage

@router.post("/reviews/upload-photo", auth=BearerAuth())
def upload_review_photo(request, file: UploadedFile = File(...), product_id: Optional[int] = Form(None)):
    """Upload a photo for a review, optimizing to WebP format."""
    try:
        from apps.catalog.models import Product, slugify_name, get_product_folder_path
        import uuid
        
        prefix = "reviews"
        new_filename = None
        
        if product_id:
            try:
                product = Product.objects.get(id=product_id)
                prefix = get_product_folder_path(product, "product_reviews")
                base_name = slugify_name(product.name)
                # Random hex to prevent conflicts
                new_filename = f"{base_name}_review_{uuid.uuid4().hex[:6]}.webp"
            except Product.DoesNotExist:
                pass
                
        # Handle optimization and saving
        from apps.image_optimizer.services import optimize_and_save_image
        url = optimize_and_save_image(file, max_width=700, prefix=prefix, custom_filename=new_filename)
        return {"url": url}
    except Exception as e:
        import uuid
        ext = os.path.splitext(file.name)[1]
        
        if product_id and 'new_filename' in locals() and new_filename:
            # Fallback if optimization fails but we have a product
            filename = f"{prefix}/{new_filename.replace('.webp', ext)}"
        else:
            filename = f"reviews/{uuid.uuid4().hex}{ext}"
            
        path = default_storage.save(filename, file)
        url = default_storage.url(path)
        if url and not (url.startswith("http://") or url.startswith("https://")):
            base_url = os.environ.get('SITE_BASE_URL', 'https://poshplexbd.com' if not __import__('django.conf').conf.settings.DEBUG else 'http://localhost:8000')
            url = f"{base_url.rstrip('/')}{url}"
        return {"url": url}

@router.get("/products/{slug}/reviews", response=List[ReviewResponseSchema])
def get_product_reviews(request, slug: str):
    """Get approved reviews for a product."""
    if slug.isdigit():
        product = get_object_or_404(Product, id=int(slug))
    else:
        product = get_object_or_404(Product, slug=slug)
    
    reviews = product.reviews.filter(is_approved=True)
    res = []
    for r in reviews:
        res.append({
            "id": r.id,
            "product_id": r.product.id,
            "product_name": r.product.name,
            "product_slug": r.product.slug,
            "username": r.user.first_name or r.user.username,
            "user_id": r.user.id,
            "customer_phone": getattr(r.user, 'crm_profile', None) and r.user.crm_profile.phone or None,
            "rating": r.rating,
            "comment": r.comment,
            "images": r.images or [],
            "is_approved": r.is_approved,
            "is_featured": r.is_featured,
            "listing_order": r.listing_order,
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat()
        })
    return res

@router.post("/products/{slug}/reviews", response=ReviewResponseSchema, auth=BearerAuth())
def create_or_update_review(request, slug: str, data: ReviewInputSchema):
    """Post or update a product review (One review per customer per product)."""
    if slug.isdigit():
        product = get_object_or_404(Product, id=int(slug))
    else:
        product = get_object_or_404(Product, slug=slug)
    user = request.auth
    existing_review = Review.objects.filter(product=product, user=user).first()
    if existing_review and existing_review.is_approved:
        raise HttpError(403, "Approved reviews cannot be edited.")
        
    review, created = Review.objects.update_or_create(
        product=product,
        user=user,
        defaults={
            "rating": data.rating,
            "comment": data.comment,
            "images": data.images,
            "is_approved": False # Reset approval on create/edit for moderation
        }
    )
    
    return {
        "id": review.id,
        "product_id": review.product.id,
        "product_name": review.product.name,
        "product_slug": review.product.slug,
        "username": review.user.first_name or review.user.username,
        "user_id": review.user.id,
        "customer_phone": getattr(review.user, 'crm_profile', None) and review.user.crm_profile.phone or None,
        "rating": review.rating,
        "comment": review.comment,
        "images": review.images,
        "is_approved": review.is_approved,
        "is_featured": review.is_featured,
        "listing_order": review.listing_order,
        "created_at": review.created_at.isoformat(),
        "updated_at": review.updated_at.isoformat()
    }

@router.get("/products/{slug}", response=ProductDetailResponseSchema)
def view_product_detail_endpoint(request, slug: str):
    """Get full product details including gallery and configurations."""
    try:
        return get_product_details(slug)
    except Exception as e:
        raise HttpError(404, str(e))

@router.get("/products/{slug}/related", response=List[ProductDetailResponseSchema])
def get_related_products(request, slug: str):
    """Get up to 4 related active products for a given product slug."""
    try:
        product = Product.objects.get(slug=slug)
    except Product.DoesNotExist:
        raise HttpError(404, "Product not found")

    cat = product.category
    if not cat and product.categories.exists():
        cat = product.categories.first()
        
    qs = Product.objects.filter(is_active=True).exclude(id=product.id)
    
    related = []
    if cat:
        related = list(qs.filter(
            Q(category=cat) | Q(categories=cat)
        ).distinct()[:4])
        
    if len(related) < 4:
        needed = 4 - len(related)
        exclude_ids = [product.id] + [p.id for p in related]
        more_products = list(qs.exclude(id__in=exclude_ids).order_by('?')[:needed])
        related.extend(more_products)
        
    res = []
    for p in related:
        try:
            res.append(get_product_details(p.slug))
        except Exception:
            pass
    return res

@router.get("/my-reviews", response=List[ReviewResponseSchema], auth=BearerAuth())
def get_my_reviews(request):
    """Get authenticated user's reviews."""
    user = request.auth
    reviews = Review.objects.filter(user=user)
    res = []
    for r in reviews:
        res.append({
            "id": r.id,
            "product_id": r.product.id,
            "product_name": r.product.name,
            "product_slug": r.product.slug,
            "username": r.user.first_name or r.user.username,
            "user_id": r.user.id,
            "customer_phone": getattr(r.user, 'crm_profile', None) and r.user.crm_profile.phone or None,
            "rating": r.rating,
            "comment": r.comment,
            "images": r.images,
            "is_approved": r.is_approved,
            "is_featured": r.is_featured,
            "listing_order": r.listing_order,
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat()
        })
    return res

@router.delete("/my-reviews/{review_id}", auth=BearerAuth())
def delete_my_review(request, review_id: int):
    """Delete current user's review."""
    user = request.auth
    review = get_object_or_404(Review, id=review_id, user=user)
    if review.is_approved:
        raise HttpError(403, "Approved reviews cannot be deleted.")
    review.delete()
    try:
        from django.core.cache import cache
        cache.clear()
    except Exception:
        pass
    return {"success": True}

@router.get("/reviews", response=List[ReviewResponseSchema])
def list_all_approved_reviews(
    request, 
    rating: Optional[int] = None, 
    min_rating: Optional[int] = None, 
    with_photos: Optional[bool] = None,
    is_featured: Optional[bool] = None
):
    """Publicly list all approved reviews with optional filters."""
    qs = Review.objects.filter(is_approved=True)
    if rating is not None:
        qs = qs.filter(rating=rating)
    if min_rating is not None:
        qs = qs.filter(rating__gte=min_rating)
    if is_featured is not None:
        qs = qs.filter(is_featured=is_featured)
    if with_photos:
        qs = qs.exclude(images=[])
        
    res = []
    for r in qs:
        res.append({
            "id": r.id,
            "product_id": r.product.id,
            "product_name": r.product.name,
            "product_slug": r.product.slug,
            "username": r.user.first_name or r.user.username,
            "user_id": r.user.id,
            "customer_phone": getattr(r.user, 'crm_profile', None) and r.user.crm_profile.phone or None,
            "rating": r.rating,
            "comment": r.comment,
            "images": r.images,
            "is_approved": r.is_approved,
            "is_featured": r.is_featured,
            "listing_order": r.listing_order,
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat()
        })
    return res

# --- Admin Reviews Endpoints ---

@router.get("/admin/reviews", response=List[ReviewResponseSchema], auth=BearerAuth())
def admin_list_reviews(request, page: int = 1, limit: int = 50):
    """List all reviews for moderation (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    
    start = (page - 1) * limit
    end = start + limit
    reviews = Review.objects.select_related('product', 'user').order_by('listing_order', '-created_at')[start:end]
    
    res = []
    for r in reviews:
        res.append({
            "id": r.id,
            "product_id": r.product.id,
            "product_name": r.product.name,
            "product_slug": r.product.slug,
            "username": r.user.first_name or r.user.username,
            "user_id": r.user.id,
            "customer_phone": getattr(r.user, 'crm_profile', None) and r.user.crm_profile.phone or None,
            "rating": r.rating,
            "comment": r.comment,
            "images": r.images,
            "is_approved": r.is_approved,
            "is_featured": r.is_featured,
            "listing_order": r.listing_order,
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat()
        })
    return res

@router.get("/admin/reviews/analytics", auth=BearerAuth())
def admin_reviews_analytics(request):
    """Get analytics report on ratings and review volume (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    from django.db.models import Avg, Count
    
    total_reviews = Review.objects.count()
    pending_reviews = Review.objects.filter(is_approved=False).count()
    approved_reviews = Review.objects.filter(is_approved=True).count()
    avg_rating = Review.objects.filter(is_approved=True).aggregate(Avg('rating'))['rating__avg'] or 0.0
    
    breakdown = {}
    for i in range(1, 6):
        breakdown[f"{i}_star"] = Review.objects.filter(rating=i).count()
        
    top_rated_qs = Review.objects.filter(is_approved=True).values('product__id', 'product__name', 'product__slug').annotate(
        avg_rating=Avg('rating'),
        review_count=Count('id')
    ).filter(review_count__gte=1).order_by('-avg_rating')[:5]
    
    top_products = []
    for tp in top_rated_qs:
        top_products.append({
            "id": tp['product__id'],
            "name": tp['product__name'],
            "slug": tp['product__slug'],
            "avg_rating": round(float(tp['avg_rating']), 1) if tp['avg_rating'] else 0.0,
            "review_count": tp['review_count']
        })
        
    return {
        "total_reviews": total_reviews,
        "pending_reviews": pending_reviews,
        "approved_reviews": approved_reviews,
        "avg_rating": round(float(avg_rating), 1),
        "rating_breakdown": breakdown,
        "top_products": top_products
    }

class AdminReviewCreateSchema(Schema):
    customer_phone: str
    product_id: int
    rating: int
    comment: str
    listing_order: int = 0
    images: Optional[List[str]] = []

@router.post("/admin/reviews/create", response=ReviewResponseSchema, auth=BearerAuth())
def admin_create_review(request, data: AdminReviewCreateSchema):
    """Create a new review on behalf of a user (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    
    from django.db import IntegrityError
    from apps.crm.models import CustomerProfile
    
    profile = get_object_or_404(CustomerProfile, phone=data.customer_phone)
    user = profile.user
    product = get_object_or_404(Product, id=data.product_id)
    
    try:
        review = Review.objects.create(
            product=product,
            user=user,
            rating=data.rating,
            comment=data.comment,
            images=data.images or [],
            is_approved=True,  # Auto-approve admin created reviews
            listing_order=data.listing_order
        )
        try:
            from django.core.cache import cache
            cache.clear()
        except Exception:
            pass
    except IntegrityError:
        raise HttpError(400, "This customer has already reviewed this product. Please edit the existing review or select a different customer.")
    
    return {
        "id": review.id,
        "product_id": review.product.id,
        "product_name": review.product.name,
        "product_slug": review.product.slug,
        "username": review.user.first_name or review.user.username,
        "user_id": review.user.id,
        "customer_phone": profile.phone,
        "rating": review.rating,
        "comment": review.comment,
        "images": review.images or [],
        "is_approved": review.is_approved,
        "is_featured": review.is_featured,
        "listing_order": review.listing_order,
        "created_at": review.created_at.isoformat(),
        "updated_at": review.updated_at.isoformat()
    }

@router.post("/admin/reviews/{int:review_id}/moderate", response=ReviewResponseSchema, auth=BearerAuth())
def admin_moderate_review(request, review_id: int, data: ReviewModerationSchema):
    """Approve/unapprove, feature/unfeature, or edit review details (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    review = get_object_or_404(Review, id=review_id)
    
    if data.is_approved is not None:
        review.is_approved = data.is_approved
    if data.is_featured is not None:
        review.is_featured = data.is_featured
    if data.listing_order is not None:
        review.listing_order = data.listing_order
    if data.comment is not None:
        review.comment = data.comment
    if data.rating is not None:
        review.rating = data.rating
    if data.images is not None:
        # Delete images that were removed during the edit
        removed_images = [img for img in review.images if img not in data.images]
        if removed_images:
            from django.core.files.storage import default_storage
            from urllib.parse import urlparse
            from django.conf import settings
            media_path = urlparse(settings.MEDIA_URL).path
            for url in removed_images:
                if url:
                    parsed = urlparse(url)
                    if parsed.path.startswith(media_path):
                        rel_path = parsed.path[len(media_path):]
                        try:
                            if default_storage.exists(rel_path):
                                default_storage.delete(rel_path)
                        except Exception:
                            pass
        
        review.images = data.images
        
    review.save()
    try:
        from django.core.cache import cache
        cache.clear()
    except Exception:
        pass
    return {
        "id": review.id,
        "product_id": review.product.id,
        "product_name": review.product.name,
        "product_slug": review.product.slug,
        "username": review.user.first_name or review.user.username,
        "user_id": review.user.id,
        "customer_phone": getattr(review.user, 'crm_profile', None) and review.user.crm_profile.phone or None,
        "rating": review.rating,
        "comment": review.comment,
        "images": review.images or [],
        "is_approved": review.is_approved,
        "is_featured": review.is_featured,
        "listing_order": review.listing_order,
        "created_at": review.created_at.isoformat(),
        "updated_at": review.updated_at.isoformat()
    }

@router.delete("/admin/reviews/{int:review_id}", auth=BearerAuth())
def admin_delete_review(request, review_id: int):
    """Delete any review (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    review = get_object_or_404(Review, id=review_id)
    review.delete()
    return {"success": True}


# --- Meta Commerce Catalog API Endpoints ---

class MetaCatalogConfigInputSchema(Schema):
    catalog_id: str
    access_token: Optional[str] = None
    auto_sync_enabled: bool = True

class MetaCatalogSyncRequestSchema(Schema):
    product_id: Optional[int] = None
    all_products: bool = False

@router.get("/meta-catalog/status", auth=BearerAuth())
def get_meta_catalog_status(request):
    """Retrieve Meta Catalog integration status and verify Graph API connection."""
    enforce_permission(request, "catalog", "view_catalog")
    from .meta_catalog_service import MetaCatalogService
    cfg = MetaCatalogService.get_config()
    connection = MetaCatalogService.test_connection()
    return {
        "catalog_id": cfg["catalog_id"],
        "has_token": cfg["has_token"],
        "auto_sync_enabled": cfg["auto_sync_enabled"],
        "connection": connection
    }

@router.post("/meta-catalog/config", auth=BearerAuth())
def update_meta_catalog_config(request, data: MetaCatalogConfigInputSchema):
    """Save Meta Catalog ID and Access Token (Admin only)."""
    enforce_permission(request, "catalog", "edit_catalog")
    from .meta_catalog_service import MetaCatalogService
    cfg = MetaCatalogService.save_config(
        catalog_id=data.catalog_id,
        access_token=data.access_token or "",
        auto_sync_enabled=data.auto_sync_enabled
    )
    return {
        "success": True,
        "catalog_id": cfg["catalog_id"],
        "has_token": cfg["has_token"],
        "auto_sync_enabled": cfg["auto_sync_enabled"]
    }

@router.post("/meta-catalog/sync", auth=BearerAuth())
def trigger_meta_catalog_sync(request, data: MetaCatalogSyncRequestSchema):
    """Manually trigger Meta Catalog synchronization (single product or entire catalog)."""
    enforce_permission(request, "catalog", "edit_catalog")
    from .meta_catalog_service import MetaCatalogService
    from .models import Product
    
    if data.all_products:
        products = list(
            Product.objects.filter(is_active=True)
            .select_related("brand", "category")
            .prefetch_related("images", "variants")
            .order_by("-id")
        )
        res = MetaCatalogService.sync_products(products, method="UPDATE")
        return {
            "success": res.get("success", False),
            "message": f"Bulk sync processed {res.get('total_synced', 0)} of {res.get('total_requested', 0)} items.",
            "details": res
        }
    elif data.product_id:
        product = Product.objects.filter(id=data.product_id).select_related("brand", "category").prefetch_related("images", "variants").first()
        if not product:
            raise HttpError(404, "Product not found")
        res = MetaCatalogService.sync_products([product], method="UPDATE")
        return {
            "success": res.get("success", False),
            "message": f"Product '{product.name}' ({product.sku}) synced to Meta.",
            "details": res
        }
    else:
        raise HttpError(400, "Must specify 'product_id' or 'all_products: true'.")
