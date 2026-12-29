import React, { useState, useEffect } from "react";
import {
  Tabs, Table, Button, Modal, Form, Input, InputNumber, Select, Tree, 
  Card, Col, Row, Space, Tag, message, Upload, Switch, Divider, Alert, Tooltip, Checkbox, Badge, Popconfirm,
  Pagination, Segmented
} from "antd";
import {
  PlusOutlined, FolderOpenOutlined, TagsOutlined, UploadOutlined, BuildOutlined,
  EditOutlined, DeleteOutlined, CopyOutlined, EyeOutlined, CheckCircleOutlined, CloseCircleOutlined,
  DownloadOutlined, MinusCircleOutlined, StarOutlined, StarFilled, HolderOutlined, ReloadOutlined,
  AppstoreOutlined, BarsOutlined
} from "@ant-design/icons";
import axios from "axios";
import type { UploadFile } from "antd/es/upload/interface";
import { DndContext, PointerSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
  rectSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useGetIdentity, useCan } from "@refinedev/core";

const API_URL = (import.meta.env.VITE_SERVER_URL || (window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:8000')) + "/api/v1/catalog";

const getAuthToken = () => {
  return localStorage.getItem("poshplex_access_token") || localStorage.getItem("poshplex_token") || "admin_imran";
};

interface DraggableUploadListItemProps {
  originNode: React.ReactElement<any, string | React.JSXElementConstructor<any>>;
  file: UploadFile<any>;
}

const DraggableUploadListItem = ({ originNode, file }: DraggableUploadListItemProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: file.uid,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    cursor: 'move',
    height: '100%',
    ...(isDragging ? { zIndex: 9999, opacity: 0.8 } : {}),
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {originNode}
    </div>
  );
};

interface SortableFeaturedCardProps {
  product: any;
  index: number;
  onRemove: (id: number) => void;
  onPreview: (slug: string) => void;
  onEdit: (product: any) => void;
}

const SortableFeaturedCard: React.FC<SortableFeaturedCardProps> = ({
  product,
  index,
  onRemove,
  onPreview,
  onEdit
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: product.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 9999 : "auto",
    opacity: isDragging ? 0.45 : 1,
    background: isDragging ? "rgba(30, 27, 75, 0.95)" : "rgba(17, 17, 26, 0.85)",
    border: isDragging ? "2px dashed #7c3aed" : "1px solid var(--border-glass, rgba(255,255,255,0.08))",
    borderRadius: 8,
    padding: "10px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxShadow: isDragging ? "0 12px 32px rgba(124, 58, 237, 0.4)" : "0 2px 8px rgba(0,0,0,0.25)",
    userSelect: "none",
    position: "relative",
    backdropFilter: "blur(8px)",
  };

  const main = product.images?.find((img: any) => img.is_main) || product.images?.[0];
  const prices = product.variants?.map((v: any) => v.selling_price) || [];
  const minPrice = prices.length ? Math.min(...prices) : product.base_price || 0;

  // Rank badge color logic: #1 Gold, #2-3 Purple, #4+ Glass Dark
  const rankBg = index === 0 
    ? "linear-gradient(135deg, #f59e0b, #d97706)" 
    : index < 3 
      ? "#7c3aed" 
      : "rgba(255,255,255,0.12)";
  const rankColor = index === 0 ? "#000" : "#fff";

  return (
    <div ref={setNodeRef} style={style}>
      <div>
        {/* Top Bar: Drag Grip and Serial Rank Badge */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div
            {...attributes}
            {...listeners}
            style={{
              cursor: "grab",
              padding: "4px 6px",
              borderRadius: 4,
              background: "rgba(255,255,255,0.06)",
              display: "flex",
              alignItems: "center",
              touchAction: "none",
            }}
            title="Drag with mouse to reorder homepage featured rank"
          >
            <HolderOutlined style={{ fontSize: 14, color: "var(--text-muted, #9ca3af)" }} />
          </div>

          <div
            style={{
              minWidth: 32,
              height: 22,
              padding: "0 6px",
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 11,
              background: rankBg,
              color: rankColor,
              letterSpacing: 0.5,
              boxShadow: index === 0 ? "0 2px 8px rgba(245, 158, 11, 0.4)" : "none",
            }}
            title={`Homepage Serial Rank #${index + 1}`}
          >
            #{index + 1}
          </div>
        </div>

        {/* Thumbnail with overlay tags */}
        <div style={{ position: "relative", width: "100%", aspectRatio: "1 / 1", borderRadius: 6, overflow: "hidden", background: "#111827", marginBottom: 8 }}>
          {main ? (
            <img
              src={main.url}
              alt={product.name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
              loading="lazy"
            />
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#6b7280" }}>
              No Img
            </div>
          )}

          {/* Type Badge & Sold Out */}
          <div style={{ position: "absolute", bottom: 4, left: 4, display: "flex", gap: 4, flexWrap: "wrap" }}>
            <Tag color={product.product_type === "variable" ? "purple" : "blue"} style={{ fontSize: 9, lineHeight: "14px", padding: "0 4px", margin: 0, border: "none" }}>
              {product.product_type?.toUpperCase()}
            </Tag>
            {product.is_sold_out && (
              <Tag color="error" style={{ fontSize: 9, lineHeight: "14px", padding: "0 4px", margin: 0, border: "none" }}>
                SOLD OUT
              </Tag>
            )}
          </div>
        </div>

        {/* Product Title clamped to 2 lines with tooltip */}
        <Tooltip title={product.name} placement="topLeft">
          <div
            style={{
              fontWeight: 600,
              fontSize: 12.5,
              color: "#fff",
              lineHeight: "17px",
              height: 34,
              overflow: "hidden",
              textOverflow: "ellipsis",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              marginBottom: 4,
            }}
          >
            {product.name}
          </div>
        </Tooltip>

        {/* SKU & Category */}
        <div style={{ fontSize: 11, color: "var(--text-muted, #9ca3af)", marginBottom: 2 }}>
          SKU: <code style={{ color: "#d1d5db" }}>{product.sku}</code>
        </div>
        {product.categories && product.categories.length > 0 && (
          <div
            style={{
              fontSize: 10.5,
              color: "#9ca3af",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              marginBottom: 4,
            }}
            title={product.categories.map((c: any) => c.name).join(", ")}
          >
            {product.categories.map((c: any) => c.name).join(", ")}
          </div>
        )}

        {/* Price */}
        <div style={{ fontWeight: 700, fontSize: 13.5, color: "#34d399", marginBottom: 6 }}>
          ৳{Math.round(minPrice)}
        </div>
      </div>

      {/* Action Footer Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 6,
          marginTop: 4,
        }}
      >
        <Tooltip title="Preview on Storefront">
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => onPreview(product.slug)}
            style={{ color: "#9ca3af", padding: "0 4px" }}
          />
        </Tooltip>
        <Tooltip title="Edit Drop Entry">
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            onClick={() => onEdit(product)}
            style={{ color: "#9ca3af", padding: "0 4px" }}
          />
        </Tooltip>
        <Popconfirm
          title="Remove from Featured?"
          description="Remove this product from homepage featured drops?"
          okText="Remove"
          cancelText="Cancel"
          okButtonProps={{ danger: true }}
          onConfirm={() => onRemove(product.id)}
        >
          <Tooltip title="Remove from Featured">
            <Button
              danger
              type="text"
              size="small"
              icon={<DeleteOutlined />}
              style={{ padding: "0 4px" }}
            />
          </Tooltip>
        </Popconfirm>
      </div>
    </div>
  );
};

const DebouncedSearchInput = ({ placeholder, onSearch, style }: { placeholder?: string, onSearch: (val: string) => void, style?: React.CSSProperties }) => {
  const [val, setVal] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => onSearch(val), 500);
    return () => clearTimeout(timer);
  }, [val, onSearch]);
  return (
    <Input 
      placeholder={placeholder} 
      style={style} 
      value={val} 
      onChange={(e) => setVal(e.target.value)} 
      allowClear 
    />
  );
};

interface ProductGridCardProps {
  product: any;
  isSelected: boolean;
  onSelect: (id: number, checked: boolean) => void;
  onToggleFeatured: (id: number, featured: boolean) => void;
  onToggleSoldOut: (id: number, soldOut: boolean) => void;
  onPreview: (slug: string) => void;
  onEdit: (product: any) => void;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
}

const ProductGridCard: React.FC<ProductGridCardProps> = ({
  product,
  isSelected,
  onSelect,
  onToggleFeatured,
  onToggleSoldOut,
  onPreview,
  onEdit,
  onDuplicate,
  onDelete
}) => {
  const main = product.images?.find((img: any) => img.is_main) || product.images?.[0];
  const prices = product.variants?.map((v: any) => v.selling_price) || [];
  const minPrice = prices.length ? Math.min(...prices) : (product.base_price || 0);

  return (
    <div
      className="posh-product-card"
      style={{
        background: isSelected ? "rgba(124, 58, 237, 0.12)" : "rgba(17, 17, 26, 0.85)",
        border: isSelected ? "1px solid #7c3aed" : "1px solid var(--border-glass, rgba(255, 255, 255, 0.08))",
        borderRadius: 6,
        padding: "6px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        transition: "all 0.18s ease-in-out",
        boxShadow: isSelected ? "0 0 10px rgba(124, 58, 237, 0.25)" : "none",
        position: "relative",
        minWidth: 0,
        height: "100%"
      }}
    >
      <div>
        {/* Top Header: Checkbox + Active & Type Badges */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <Checkbox 
            checked={isSelected} 
            onChange={(e) => onSelect(product.id, e.target.checked)} 
            style={{ transform: "scale(0.85)" }} 
          />
          <Space size={3}>
            {product.is_active ? (
              <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 4px", borderRadius: 3, background: "rgba(16, 185, 129, 0.15)", color: "#10b981", border: "1px solid rgba(16, 185, 129, 0.3)" }}>
                ACT
              </span>
            ) : (
              <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 4px", borderRadius: 3, background: "rgba(156, 163, 175, 0.15)", color: "#9ca3af", border: "1px solid rgba(156, 163, 175, 0.3)" }}>
                INA
              </span>
            )}
            <span style={{ fontSize: 9, fontWeight: 600, padding: "1px 4px", borderRadius: 3, background: product.product_type === "variable" ? "rgba(168, 85, 247, 0.15)" : "rgba(59, 130, 246, 0.15)", color: product.product_type === "variable" ? "#c084fc" : "#60a5fa" }}>
              {product.product_type === "variable" ? "VAR" : "SMP"}
            </span>
          </Space>
        </div>

        {/* Thumbnail Image Box (1:1 aspect ratio with status ribbons) */}
        <div 
          style={{ 
            width: "100%", 
            paddingTop: "100%", 
            position: "relative", 
            borderRadius: 4, 
            overflow: "hidden", 
            background: "#181824",
            border: "1px solid rgba(255, 255, 255, 0.06)",
            marginBottom: 6
          }}
        >
          {main ? (
            <img 
              src={main.url} 
              alt={product.name} 
              style={{ 
                position: "absolute", 
                top: 0, 
                left: 0, 
                width: "100%", 
                height: "100%", 
                objectFit: "cover" 
              }} 
            />
          ) : (
            <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "var(--text-muted)" }}>
              No Img
            </div>
          )}

          {/* Overlaid Badges */}
          {product.is_sold_out && (
            <div style={{ position: "absolute", bottom: 4, left: 4, background: "rgba(220, 38, 38, 0.9)", color: "#fff", fontSize: 9, fontWeight: 800, padding: "1px 5px", borderRadius: 3, letterSpacing: 0.5, boxShadow: "0 2px 4px rgba(0,0,0,0.5)" }}>
              SOLD OUT
            </div>
          )}
          {product.is_featured && (
            <div style={{ position: "absolute", top: 4, right: 4, background: "rgba(0,0,0,0.75)", border: "1px solid #faad14", color: "#faad14", fontSize: 9, fontWeight: 800, padding: "1px 4px", borderRadius: 3, display: "flex", alignItems: "center", gap: 2 }}>
              <StarFilled style={{ fontSize: 9 }} />
            </div>
          )}
        </div>

        {/* Product Name (truncated with tooltip) */}
        <Tooltip title={product.name} placement="topLeft">
          <div className="posh-product-card-name" style={{ fontSize: 12, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: "16px" }}>
            {product.name}
          </div>
        </Tooltip>

        {/* SKU & Category */}
        <div className="posh-product-card-meta" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 2, fontSize: 10, color: "var(--text-muted, #9ca3af)", lineHeight: "14px" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "55%" }}>
            <code>{product.sku}</code>
          </span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "42%", textAlign: "right" }}>
            {product.categories?.[0]?.name || product.brand?.name || ""}
          </span>
        </div>

        {/* Pricing */}
        <div className="posh-product-card-price" style={{ marginTop: 3, display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: "#10b981" }}>
            ৳{Math.round(minPrice)}
          </span>
          {(() => {
            const isSimple = product.product_type === "simple";
            const variants = product.variants || [];
            let isMissingCost = false;
            let costDisplay = "";

            if (isSimple) {
              const cost = product.purchase_price ?? variants[0]?.purchase_price;
              if (cost === undefined || cost === null || Number(cost) <= 0) {
                isMissingCost = true;
              } else {
                costDisplay = `Cost: ৳${Math.round(Number(cost))}`;
              }
            } else {
              const missingVariants = variants.filter((v: any) => v.is_active && (v.purchase_price === undefined || v.purchase_price === null || Number(v.purchase_price) <= 0));
              if (missingVariants.length > 0 || variants.length === 0) {
                isMissingCost = true;
                costDisplay = `${missingVariants.length} var missing cost`;
              } else {
                const costs = variants.map((v: any) => Number(v.purchase_price)).filter((n: number) => n > 0);
                const minCost = Math.min(...costs);
                const maxCost = Math.max(...costs);
                costDisplay = minCost === maxCost ? `Cost: ৳${Math.round(minCost)}` : `Cost: ৳${Math.round(minCost)}-${Math.round(maxCost)}`;
              }
            }

            if (isMissingCost) {
              return (
                <Tooltip title={isSimple ? "Simple product missing costing / purchase price" : "One or more active variants are missing costing price"}>
                  <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 4px", borderRadius: 3, background: "rgba(239, 68, 68, 0.15)", color: "#ef4444", border: "1px solid rgba(239, 68, 68, 0.3)" }}>
                    NO COST
                  </span>
                </Tooltip>
              );
            }
            return (
              <span style={{ fontSize: 9, color: "rgba(255,255,255,0.45)" }}>
                {costDisplay}
              </span>
            );
          })()}
        </div>
      </div>

      {/* Controls & Actions Bottom Section */}
      <div style={{ marginTop: 6, borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 5 }}>
        {/* Toggle Switches Row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
          {/* Featured Toggle */}
          <Tooltip title={product.is_featured ? "Featured Drop (Click to unfeature)" : "Standard Drop (Click to feature)"}>
            <div 
              onClick={() => onToggleFeatured(product.id, !product.is_featured)}
              style={{
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 3,
                fontSize: 9,
                fontWeight: 600,
                padding: "2px 5px",
                borderRadius: 3,
                background: product.is_featured ? "rgba(250, 173, 20, 0.18)" : "rgba(255, 255, 255, 0.05)",
                color: product.is_featured ? "#faad14" : "#9ca3af",
                border: product.is_featured ? "1px solid rgba(250, 173, 20, 0.4)" : "1px solid rgba(255, 255, 255, 0.08)"
              }}
            >
              <StarFilled style={{ fontSize: 9, color: product.is_featured ? "#faad14" : "#6b7280" }} />
              <span>{product.is_featured ? "STAR" : "DROP"}</span>
            </div>
          </Tooltip>

          {/* Sold Out Toggle */}
          <Tooltip title={product.is_sold_out ? "Mark as In Stock" : "Mark as Sold Out"}>
            <div 
              onClick={() => onToggleSoldOut(product.id, !product.is_sold_out)}
              style={{
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 3,
                fontSize: 9,
                fontWeight: 600,
                padding: "2px 5px",
                borderRadius: 3,
                background: product.is_sold_out ? "rgba(239, 68, 68, 0.18)" : "rgba(16, 185, 129, 0.12)",
                color: product.is_sold_out ? "#ef4444" : "#10b981",
                border: product.is_sold_out ? "1px solid rgba(239, 68, 68, 0.4)" : "1px solid rgba(16, 185, 129, 0.3)"
              }}
            >
              <span>{product.is_sold_out ? "SOLD" : "STOCK"}</span>
            </div>
          </Tooltip>
        </div>

        {/* Action Icon Buttons */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.25)", borderRadius: 4, padding: "2px" }}>
          <Tooltip title="Preview on Store">
            <Button 
              type="text" 
              size="small" 
              icon={<EyeOutlined style={{ fontSize: 12 }} />} 
              onClick={() => onPreview(product.slug)} 
              style={{ padding: "0 4px", height: 22, color: "#9ca3af" }}
            />
          </Tooltip>
          <Tooltip title="Edit Drop Entry">
            <Button 
              type="text" 
              size="small" 
              icon={<EditOutlined style={{ fontSize: 12, color: "#60a5fa" }} />} 
              onClick={() => onEdit(product)} 
              style={{ padding: "0 4px", height: 22 }}
            />
          </Tooltip>
          <Tooltip title="Duplicate Drop Entry">
            <Button 
              type="text" 
              size="small" 
              icon={<CopyOutlined style={{ fontSize: 12, color: "#c084fc" }} />} 
              onClick={() => onDuplicate(product.id)} 
              style={{ padding: "0 4px", height: 22 }}
            />
          </Tooltip>
          <Popconfirm
            title="Delete product?"
            description="Are you sure you want to delete this product?"
            onConfirm={() => onDelete(product.id)}
            okText="Delete"
            cancelText="Cancel"
            okButtonProps={{ danger: true, size: "small" }}
            cancelButtonProps={{ size: "small" }}
          >
            <Button 
              type="text" 
              danger 
              size="small" 
              icon={<DeleteOutlined style={{ fontSize: 12 }} />} 
              style={{ padding: "0 4px", height: 22 }}
            />
          </Popconfirm>
        </div>
      </div>
    </div>
  );
};

export const Catalog: React.FC = () => {
  const { data: identity } = useGetIdentity<any>();
  const isSuperUser = !!(identity?.permissions?.superuser || identity?.is_superuser);

  const [activeTab, setActiveTab] = useState("1");
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [attributes, setAttributes] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [sizeTemplates, setSizeTemplates] = useState<any[]>([]);
  const [careTemplates, setCareTemplates] = useState<any[]>([]);

  // Search, Filters & Pagination
  const [searchText, setSearchText] = useState("");
  const [filterCategory, setFilterCategory] = useState<number | undefined>(undefined);
  const [filterBrand, setFilterBrand] = useState<number | undefined>(undefined);
  const [filterStatus, setFilterStatus] = useState<boolean | undefined>(undefined);
  const [filterCosting, setFilterCosting] = useState<boolean | undefined>(undefined);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [totalProducts, setTotalProducts] = useState(0);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

  // Featured Products Reordering State
  const [featuredProducts, setFeaturedProducts] = useState<any[]>([]);
  const [featuredLoading, setFeaturedLoading] = useState(false);
  const [isSavingFeaturedOrder, setIsSavingFeaturedOrder] = useState(false);

  // Selected row keys for bulk operations
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // Modals state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isAttributeModalOpen, setIsAttributeModalOpen] = useState(false);
  
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categoryImage, setCategoryImage] = useState<File | null>(null);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [isSizeModalOpen, setIsSizeModalOpen] = useState(false);
  const [isCareModalOpen, setIsCareModalOpen] = useState(false);

  const [editingCategory, setEditingCategory] = useState<any>(null);
  const [editingBrand, setEditingBrand] = useState<any>(null);
  const [editingSize, setEditingSize] = useState<any>(null);
  const [editingCare, setEditingCare] = useState<any>(null);
  const [editingAttribute, setEditingAttribute] = useState<any>(null);

  // Variant Builder
  const [productType, setProductType] = useState<"simple" | "variable">("simple");
  const [variantBuilderOptions, setVariantBuilderOptions] = useState<Record<string, string[]>>({});
  const [variantsList, setVariantsList] = useState<any[]>([]);
  const [bulkPurchasePrice, setBulkPurchasePrice] = useState<number | null>(null);
  const [bulkSellingPrice, setBulkSellingPrice] = useState<number | null>(null);

  // Form hooks
  const [productForm] = Form.useForm();
  const [attributeForm] = Form.useForm();
  const [categoryForm] = Form.useForm();
  const [brandForm] = Form.useForm();
  const [sizeForm] = Form.useForm();
  const [careForm] = Form.useForm();

  // CSV Import mapping state
  const [csvFile, setCsvFile] = useState<any>(null);
  const [parsedCsvData, setParsedCsvData] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [columnMapping, setColumnMapping] = useState({
    name: "",
    sku: "",
    product_type: "",
    short_description: "",
    description: "",
    base_price: "",
    category: "",
    subcategory: "",
    brand: "",
    image_url: "",
    variant_sku: "",
    variant_image_url: "",
    variant_price: "",
    variant_size: "",
    variant_color: ""
  });
  const [defaultSettings, setDefaultSettings] = useState<{ category_id?: number; brand_id?: number; product_type?: "simple" | "variable" }>({});
  const [importLoading, setImportLoading] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });

  // Product Media Upload state
  const [fileList, setFileList] = useState<any[]>([]);
  const [mainImageUid, setMainImageUid] = useState<string | null>(null);
  const [deletedImageIds, setDeletedImageIds] = useState<number[]>([]);

  // Load catalog metadata helpers
  const loadMetadata = async () => {
    try {
      const [catRes, attrRes, brandRes, sizeRes, careRes] = await Promise.all([
        axios.get(`${API_URL}/categories/tree?admin=true`),
        axios.get(`${API_URL}/attributes`),
        axios.get(`${API_URL}/brands`),
        axios.get(`${API_URL}/templates/size`),
        axios.get(`${API_URL}/templates/care`)
      ]);
      setCategories(catRes.data);
      setAttributes(attrRes.data);
      setBrands(brandRes.data);
      setSizeTemplates(sizeRes.data);
      setCareTemplates(careRes.data);
    } catch (err) {
      console.error("Metadata load failed", err);
    }
  };

  // Fetch paginated and filtered products list
  const fetchProducts = async () => {
    setLoading(true);
    try {
      const params: any = {
        page: currentPage,
        limit: pageSize,
      };
      if (searchText) params.search = searchText;
      if (filterCategory) params.category_id = filterCategory;
      if (filterBrand) params.brand_id = filterBrand;
      if (filterStatus !== undefined) params.is_active = filterStatus;
      if (filterCosting !== undefined) params.has_costing = filterCosting;

      const res = await axios.get(`${API_URL}/products`, { params });
      setProducts(res.data.results);
      setTotalProducts(res.data.count);
    } catch (err) {
      message.error("Failed to load products list.");
    } finally {
      setLoading(false);
    }
  };

  // Fetch homepage featured products list
  const fetchFeaturedProducts = async () => {
    setFeaturedLoading(true);
    try {
      const res = await axios.get(`${API_URL}/products`, {
        params: { is_featured: true, limit: 100 }
      });
      setFeaturedProducts(res.data.results || []);
    } catch (err) {
      console.error("Failed to load featured products", err);
    } finally {
      setFeaturedLoading(false);
    }
  };

  // Reset page to 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchText, filterCategory, filterBrand, filterStatus, filterCosting]);

  // Fetch products when page, page size, or filters change
  useEffect(() => {
    fetchProducts();
  }, [searchText, filterCategory, filterBrand, filterStatus, filterCosting, currentPage, pageSize]);

  useEffect(() => {
    loadMetadata();
    fetchFeaturedProducts();
  }, []);

  useEffect(() => {
    if (activeTab === "featured") {
      fetchFeaturedProducts();
    }
  }, [activeTab]);

  const openEditCategory = (node: any) => {
    setEditingCategory(node);
    categoryForm.setFieldsValue({
      name: node.name,
      slug: node.slug,
      parent_id: node.parent_id,
      listing_order: node.listing_order || 0,
      is_active: node.is_active,
      is_highlighted: !!node.is_highlighted,
      highlight_color: node.highlight_color || "#e11d48",
      highlight_label: node.highlight_label || "",
    });
    setCategoryImage(null);
    setIsCategoryModalOpen(true);
  };

  const openEditBrand = (brand: any) => {
    setEditingBrand(brand);
    brandForm.setFieldsValue(brand);
    setIsBrandModalOpen(true);
  };

  const openEditSize = (size: any) => {
    setEditingSize(size);
    let tables = [];
    if (size.tables && size.tables.length > 0) {
      tables = size.tables.map((t: any) => ({
        name: t.name,
        headers: t.headers ? t.headers.join(",") : "",
        rows: t.rows ? t.rows.map((r: any) => r.join(",")).join("\n") : ""
      }));
    } else {
      tables = [{
        name: "Size Guide",
        headers: size.headers ? size.headers.join(",") : "",
        rows: size.rows ? size.rows.map((r: any) => r.join(",")).join("\n") : ""
      }];
    }
    sizeForm.setFieldsValue({
      name: size.name,
      tables
    });
    setIsSizeModalOpen(true);
  };

  const openEditCare = (care: any) => {
    setEditingCare(care);
    careForm.setFieldsValue(care);
    setIsCareModalOpen(true);
  };

  const openEditAttribute = (attr: any) => {
    setEditingAttribute(attr);
    let choices_list: any[] = [];
    if (attr.choices && Array.isArray(attr.choices)) {
      choices_list = attr.choices.map((c: string) => ({
        value: c,
        meta: attr.choice_metadata ? attr.choice_metadata[c] || "" : ""
      }));
    }
    attributeForm.setFieldsValue({
      ...attr,
      choices: attr.choices ? attr.choices.join(",") : "",
      choices_list
    });
    setIsAttributeModalOpen(true);
  };

  const toggleCategoryActive = async (node: any, checked: boolean) => {
    try {
      const token = getAuthToken();
      await axios.put(`${API_URL}/categories/${node.id}`, {
        name: node.name,
        slug: node.slug,
        parent_id: node.parent_id,
        listing_order: node.listing_order || 0,
        is_active: checked,
        is_highlighted: !!node.is_highlighted,
        highlight_color: node.highlight_color || "#e11d48",
        highlight_label: node.highlight_label || "",
      }, { headers: { Authorization: `Bearer ${token}` } });
      message.success(`Category ${checked ? 'activated' : 'deactivated'}`);
      loadMetadata();
    } catch (err) {
      message.error("Failed to toggle category status.");
    }
  };

  // Format Category Tree with drag handle visual cue and actions
  const formatTreeData = (nodes: any[]): any[] => {
    return nodes.map((node) => ({
      title: (
        <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', maxWidth: 500, alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <HolderOutlined style={{ color: "var(--text-muted, #9ca3af)", fontSize: 13, cursor: "grab" }} title="Drag with mouse to reorder or move under another category" />
            <span style={{ fontWeight: 500 }}>{node.name}</span>
            {node.is_highlighted && (
              <span
                title={`Glow Highlight Enabled (${node.parent_id ? "Subcategory: Prism Shimmer" : "Parent: Editorial Halo"})`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "0 6px",
                  borderRadius: 999,
                  background: `${node.highlight_color || "#e11d48"}22`,
                  color: node.highlight_color || "#e11d48",
                  border: `1px solid ${node.highlight_color || "#e11d48"}66`,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: node.highlight_color || "#e11d48" }} />
                {node.highlight_label ? node.highlight_label : (node.parent_id ? "SHIMMER" : "GLOW")}
              </span>
            )}
            {!node.is_active && <Tag color="default" style={{ marginLeft: 4, fontSize: 10 }}>Inactive</Tag>}
          </span>
          <Space size="small">
             <Switch checked={node.is_active} size="small" onChange={(checked, e) => { e.stopPropagation(); toggleCategoryActive(node, checked); }} />
             <Tooltip title="Edit Category">
               <EditOutlined onClick={(e) => { e.stopPropagation(); openEditCategory(node); }} style={{ color: 'var(--ant-primary-color)', cursor: 'pointer' }} />
             </Tooltip>
             <Popconfirm title="Delete this category?" onConfirm={(e) => { e?.stopPropagation(); handleGenericDelete(`/categories/${node.id}`); }} onCancel={(e) => e?.stopPropagation()}>
               <DeleteOutlined onClick={(e) => e.stopPropagation()} style={{ color: 'red', cursor: 'pointer' }} />
             </Popconfirm>
          </Space>
        </span>
      ),
      key: node.id,
      categoryNode: node,
      children: node.children && node.children.length ? formatTreeData(node.children) : [],
    }));
  };
  const treeData = formatTreeData(categories);

  // Handle Category Tree mouse drag-and-drop reordering
  const handleTreeDrop = async (info: any) => {
    const dropKey = Number(info.node.key);
    const dragKey = Number(info.dragNode.key);
    const dropPos = (info.node.pos as string).split('-');
    const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);

    // Helper: check if targetKey is a descendant of node to prevent cyclic references
    const isDescendant = (node: any, targetKey: number): boolean => {
      if (!node.children || !node.children.length) return false;
      for (const child of node.children) {
        if (child.id === targetKey) return true;
        if (isDescendant(child, targetKey)) return true;
      }
      return false;
    };

    // Deep clone categories to manipulate
    const data = JSON.parse(JSON.stringify(categories));

    // Find drag node and remove it from its current position
    let dragObj: any = null;
    const findAndRemove = (list: any[], key: number): boolean => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === key) {
          dragObj = list[i];
          list.splice(i, 1);
          return true;
        }
        if (list[i].children && list[i].children.length) {
          if (findAndRemove(list[i].children, key)) return true;
        }
      }
      return false;
    };

    findAndRemove(data, dragKey);

    if (!dragObj) return;

    // Cycle check: Cannot drop into self or descendants
    if (dragKey === dropKey || isDescendant(dragObj, dropKey)) {
      message.warning("Cannot drop a category into its own subcategory hierarchy.");
      return;
    }

    if (!info.dropToGap) {
      // Dropped directly on node -> becomes child of dropKey
      const insertAsChild = (list: any[], key: number): boolean => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].id === key) {
            list[i].children = list[i].children || [];
            dragObj.parent_id = list[i].id;
            list[i].children.push(dragObj);
            return true;
          }
          if (list[i].children && list[i].children.length) {
            if (insertAsChild(list[i].children, key)) return true;
          }
        }
        return false;
      };
      insertAsChild(data, dropKey);
    } else {
      // Dropped into gap between nodes: before or after dropKey
      let targetArr: any[] = [];
      let targetIndex = -1;
      let targetParentId: number | null = null;

      const findTarget = (list: any[], key: number, parentId: number | null): boolean => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].id === key) {
            targetArr = list;
            targetIndex = i;
            targetParentId = parentId;
            return true;
          }
          if (list[i].children && list[i].children.length) {
            if (findTarget(list[i].children, key, list[i].id)) return true;
          }
        }
        return false;
      };

      findTarget(data, dropKey, null);

      if (targetIndex !== -1) {
        dragObj.parent_id = targetParentId;
        if (dropPosition === -1) {
          // Drop before target
          targetArr.splice(targetIndex, 0, dragObj);
        } else {
          // Drop after target
          targetArr.splice(targetIndex + 1, 0, dragObj);
        }
      }
    }

    // Traverse new tree to assign sequential listing_order (0, 1, 2...) for all categories
    const updates: Array<{ id: number; parent_id: number | null; listing_order: number }> = [];
    const assignOrders = (list: any[], parentId: number | null) => {
      list.forEach((item: any, idx: number) => {
        item.parent_id = parentId;
        item.listing_order = idx;
        updates.push({
          id: item.id,
          parent_id: parentId,
          listing_order: idx,
        });
        if (item.children && item.children.length) {
          assignOrders(item.children, item.id);
        }
      });
    };

    assignOrders(data, null);

    // Optimistically update local categories state
    setCategories(data);

    // Persist new ordering to backend API
    try {
      const token = getAuthToken();
      await axios.post(`${API_URL}/categories/reorder`, { items: updates }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success("Category tree ordering updated successfully!");
    } catch (err: any) {
      console.error("Failed to persist category order:", err);
      message.error(err.response?.data?.message || err.response?.data?.detail || "Failed to update category order.");
      loadMetadata(); // Revert back to server state on error
    }
  };

  // Duplicate product
  const handleDuplicate = async (id: number) => {
    try {
      const token = getAuthToken();
      await axios.post(`${API_URL}/products/${id}/duplicate`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success("Product duplicated as a draft successfully!");
      fetchProducts();
    } catch (err: any) {
      message.error(err.response?.data?.message || "Duplication failed.");
    }
  };

  // Delete product checking past orders
  const handleDelete = async (id: number) => {
    try {
      const token = getAuthToken();
      await axios.delete(`${API_URL}/products/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success("Product deleted successfully.");
      fetchProducts();
    } catch (err: any) {
      Modal.error({
        title: "Product Deletion Failed",
        content: err.response?.data?.message || err.response?.data?.detail || "An unexpected error occurred while deleting the product."
      });
    }
  };

  // Instantly toggle product sold out status
  const handleToggleSoldOut = async (id: number, isSoldOut: boolean) => {
    try {
      const token = getAuthToken();
      await axios.patch(`${API_URL}/products/${id}/sold-out`, {
        is_sold_out: isSoldOut
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success(`Product marked as ${isSoldOut ? "SOLD OUT" : "IN STOCK"}.`);
      setProducts(prev => prev.map(p => p.id === id ? { ...p, is_sold_out: isSoldOut } : p));
    } catch (err: any) {
      message.error(err.response?.data?.message || err.response?.data?.detail || "Failed to update sold out status.");
    }
  };

  // Instantly toggle product featured status
  const handleToggleFeatured = async (id: number, isFeatured: boolean) => {
    try {
      const token = getAuthToken();
      await axios.patch(`${API_URL}/products/${id}/featured`, {
        is_featured: isFeatured
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success(`Product ${isFeatured ? "added to" : "removed from"} Featured Drops.`);
      setProducts(prev => prev.map(p => p.id === id ? { ...p, is_featured: isFeatured } : p));
      if (!isFeatured) {
        setFeaturedProducts(prev => prev.filter(p => p.id !== id));
      } else {
        fetchFeaturedProducts();
      }
    } catch (err: any) {
      message.error(err.response?.data?.message || err.response?.data?.detail || "Failed to update featured status.");
    }
  };

  // Drag and drop sensors with activation distance constraint so clicks/buttons aren't intercepted
  const featuredSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  // Save new featured sequence order to database and bust cache
  const saveFeaturedOrder = async (itemsList: any[]) => {
    setIsSavingFeaturedOrder(true);
    try {
      const token = getAuthToken();
      const payload = itemsList.map((item, idx) => ({
        id: item.id,
        order: idx + 1
      }));
      await axios.post(`${API_URL}/products/reorder-featured`, {
        items: payload
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      message.success("Homepage featured order updated!");
    } catch (err: any) {
      message.error(err.response?.data?.message || err.response?.data?.detail || "Failed to save featured order.");
      fetchFeaturedProducts();
    } finally {
      setIsSavingFeaturedOrder(false);
    }
  };

  // Handle reorder on mouse drag end
  const handleFeaturedDragEnd = async (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = featuredProducts.findIndex(item => item.id === active.id);
    const newIndex = featuredProducts.findIndex(item => item.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(featuredProducts, oldIndex, newIndex);
    setFeaturedProducts(reordered);
    await saveFeaturedOrder(reordered);
  };

  // Bulk status updates
  const handleBulkStatusUpdate = async (active: boolean) => {
    try {
      const token = getAuthToken();
      await Promise.all(
        selectedRowKeys.map(async (key) => {
          const prod = products.find(p => p.id === key);
          if (prod) {
            await axios.put(`${API_URL}/products/${prod.id}`, {
              name: prod.name,
              sku: prod.sku,
              product_type: prod.product_type,
              short_description: prod.short_description,
              description: prod.description,
              is_active: active,
              is_featured: prod.is_featured,
              base_price: prod.base_price,
              brand_id: prod.brand?.id,
              category_ids: prod.categories.map((c: any) => c.id),
              variants: prod.variants
            }, {
              headers: { Authorization: `Bearer ${token}` }
            });
          }
        })
      );
      message.success(`Successfully ${active ? "activated" : "deactivated"} selected items.`);
      setSelectedRowKeys([]);
      fetchProducts();
    } catch (err) {
      message.error("Bulk status update failed.");
    }
  };

  // Bulk Delete
  const handleBulkDelete = async () => {
    Modal.confirm({
      title: "Confirm Bulk Deletion",
      content: "Are you sure you want to delete these products? Products in past orders will block the deletion cascade.",
      onOk: async () => {
        let successCount = 0;
        let failCount = 0;
        const token = getAuthToken();
        
        for (const key of selectedRowKeys) {
          try {
            await axios.delete(`${API_URL}/products/${key}`, {
              headers: { Authorization: `Bearer ${token}` }
            });
            successCount++;
          } catch (err) {
            failCount++;
          }
        }
        if (successCount > 0) message.success(`Deleted ${successCount} products.`);
        if (failCount > 0) message.warning(`${failCount} products blocked from deletion due to past orders.`);
        setSelectedRowKeys([]);
        fetchProducts();
      }
    });
  };

  // Open Edit Product Modal
  const openEditModal = (product: any) => {
    setEditingProduct(product);
    setProductType(product.product_type);
    setVariantBuilderOptions({});
    
    // Set variant values list
    setVariantsList(product.variants || []);
    
    // Set images
    setFileList(product.images ? product.images.map((img: any) => ({
      uid: img.id.toString(),
      name: `Image ${img.id}`,
      status: 'done',
      url: img.url,
      response: { id: img.id }
    })) : []);
    const mainImg = product.images?.find((img: any) => img.is_main);
    setMainImageUid(mainImg ? mainImg.id.toString() : null);

    setDeletedImageIds([]);
    
    productForm.setFieldsValue({
      name: product.name,
      sku: product.sku,
      product_type: product.product_type,
      short_description: product.short_description,
      description: product.description,
      is_active: product.is_active,
      is_featured: product.is_featured,
      is_sold_out: !!product.is_sold_out,
      is_glowing: !!product.is_glowing,
      glow_color: product.glow_color || "#e11d48",
      badge_text: product.badge_text || "",
      base_price: product.base_price,
      purchase_price: product.purchase_price !== undefined && product.purchase_price !== null 
        ? product.purchase_price 
        : (product.variants?.[0]?.purchase_price ?? null),
      brand_id: product.brand?.id,
      category_ids: product.categories.map((c: any) => c.id),
      size_guide_template_id: product.size_guide_template_id,
      care_instructions_template_id: product.care_instructions_template_id,
      youtube_video_url: product.youtube_video_url,
      video_urls: Array.isArray(product.video_urls) && product.video_urls.length > 0
        ? product.video_urls.filter((u: any) => String(u || "").trim())
        : (product.youtube_video_url ? [String(product.youtube_video_url).trim()] : [""]),
      video_autoplay: product.video_autoplay,
      video_mute: product.video_mute,
      image_filenames: ""
    });
    setIsProductModalOpen(true);
  };

  // Drag and Drop for Upload Gallery
  const sensor = useSensor(PointerSensor, {
    activationConstraint: { distance: 10 },
  });

  const onDragEnd = ({ active, over }: any) => {
    if (active.id !== over?.id) {
      setFileList((prev) => {
        const activeIndex = prev.findIndex((i) => i.uid === active.id);
        const overIndex = prev.findIndex((i) => i.uid === over?.id);
        const newArray = arrayMove(prev, activeIndex, overIndex);
        if (newArray.length > 0) {
            setMainImageUid(newArray[0].uid);
        }
        return newArray;
      });
    }
  };

  useEffect(() => {
    if (fileList.length > 0 && (!mainImageUid || !fileList.some(f => f.uid === mainImageUid))) {
      setMainImageUid(fileList[0].uid);
    }
  }, [fileList, mainImageUid]);

  // Open Add Product Modal
  const openAddModal = () => {
    setEditingProduct(null);
    setProductType("simple");
    setVariantsList([]);
    setFileList([]);
    setMainImageUid(null);
    setDeletedImageIds([]);
    setVariantBuilderOptions({});
    productForm.resetFields();
    productForm.setFieldsValue({ is_active: true, is_featured: false, is_sold_out: false, is_glowing: false, glow_color: "#e11d48", badge_text: "", product_type: "simple", purchase_price: null, image_filenames: "", video_urls: [""] });
    setIsProductModalOpen(true);
  };

  const handleProductSubmit = async (values: any) => {
    setIsSavingProduct(true);
    try {
      const token = getAuthToken();
      let productId = editingProduct?.id;
      let isNew = false;

      // 1. Explicitly purge any deleted images from Cloudflare R2 and backend database
      if (editingProduct && deletedImageIds.length > 0) {
        for (const delId of deletedImageIds) {
          try {
            await axios.delete(`${API_URL}/products/${productId}/images/${delId}`, {
              headers: { Authorization: `Bearer ${token}` }
            });
          } catch (delErr) {
            console.warn(`Failed to delete image ${delId} via endpoint:`, delErr);
          }
        }
      }

      const cleanVariants = (productType === "variable" ? variantsList : []).map(v => ({
        ...v,
        image_id: (typeof v.image_id === 'number' && !deletedImageIds.includes(v.image_id)) ? v.image_id : null
      }));

      const filenames = fileList
        .filter(f => !f.originFileObj)
        .map(f => f.url ? f.url.split('/').pop() || "" : "")
        .filter(s => s);

      const manualFilenames = (values.image_filenames || "")
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);

      const combinedImageUrls = Array.from(new Set([...filenames, ...manualFilenames]));

      const { image_filenames, video_urls: rawVideoUrls, ...restValues } = values;

      const cleanedVideoUrls: string[] = Array.from(
        new Set(
          (Array.isArray(rawVideoUrls) ? rawVideoUrls : [])
            .map((u: any) => String(u || "").trim())
            .filter(Boolean)
        )
      );

      const payload = { 
        ...restValues, 
        video_urls: cleanedVideoUrls,
        youtube_video_url: cleanedVideoUrls[0] || "",
        variants: cleanVariants,
        deleted_image_ids: deletedImageIds,
        image_urls: combinedImageUrls
      };

      let createdProductData: any = null;

      if (editingProduct) {
        const res = await axios.put(`${API_URL}/products/${productId}`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        createdProductData = res.data;
      } else {
        const res = await axios.post(`${API_URL}/products`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        productId = res.data.id;
        createdProductData = res.data;
        isNew = true;
      }

      try {
        const uidMap: Record<string, number> = {};
        let needsSecondPass = false;

        let currentOrder = 1;
        for (let i = 0; i < fileList.length; i++) {
          const file = fileList[i];
          const isMain = mainImageUid === file.uid;
          const assignedOrder = isMain ? 0 : currentOrder;
          if (!isMain) currentOrder++;

          if (file.originFileObj) {
            const formData = new FormData();
            formData.append("file", file.originFileObj);
            formData.append("is_main", isMain ? "true" : "false");
            formData.append("order", assignedOrder.toString());

            const upRes = await axios.post(`${API_URL}/products/${productId}/images`, formData, {
              headers: { 
                "Content-Type": "multipart/form-data",
                Authorization: `Bearer ${token}` 
              }
            });
            uidMap[file.uid] = upRes.data.id;
            needsSecondPass = true;
          } else {
            // Existing image: update its is_main and order via the new PUT endpoint
            const imageId = file.response?.id || file.uid;
            if (imageId && !isNaN(Number(imageId))) {
              try {
                await axios.put(`${API_URL}/products/${productId}/images/${imageId}`, {
                  is_main: isMain,
                  order: assignedOrder
                }, {
                  headers: { Authorization: `Bearer ${token}` }
                });
              } catch (imgErr) {
                console.warn(`Failed to update existing image ${imageId}:`, imgErr);
              }
            }
          }
        }

        if (needsSecondPass && productType === "variable") {
          const serverVariants = createdProductData?.variants || [];
          
          const updatedVariants = variantsList.map(v => {
            const serverVariant = serverVariants.find((sv: any) => sv.sku === v.sku);
            return {
              ...v,
              id: serverVariant ? serverVariant.id : v.id,
              image_id: uidMap[v.image_id] || (typeof v.image_id === 'number' ? v.image_id : null)
            };
          });
          
          const { image_filenames: _, ...cleanValues } = values;
          await axios.put(`${API_URL}/products/${productId}`, {
             ...cleanValues,
             base_price: cleanValues.base_price !== undefined ? cleanValues.base_price : (editingProduct?.base_price || 0),
             purchase_price: cleanValues.purchase_price !== undefined ? cleanValues.purchase_price : (editingProduct?.purchase_price ?? null),
             variants: updatedVariants
          }, { headers: { Authorization: `Bearer ${token}` } });
        }

        message.success(isNew ? "Product created successfully." : "Product updated successfully.");
        setIsProductModalOpen(false);
        // User requested a hard reload to ensure all data is properly synced
        window.location.reload();
      } catch (innerErr) {
        if (isNew && productId) {
          try {
            await axios.delete(`${API_URL}/products/${productId}`, { headers: { Authorization: `Bearer ${token}` } });
            console.log("Rolled back partially created product:", productId);
          } catch (rollbackErr) {
            console.error("Critical: Failed to rollback partially created product", rollbackErr);
          }
        }
        throw innerErr;
      }
    } catch (err: any) {
      const data = err.response?.data;
      let errMsg = "Failed to save product.";
      if (data) {
        if (data.message) errMsg = data.message;
        else if (Array.isArray(data.detail)) {
          errMsg = data.detail.map((d: any) => `${d.loc.join('.')}: ${d.msg}`).join(', ');
        } else if (typeof data.detail === 'string') {
          errMsg = data.detail;
        } else {
          errMsg = JSON.stringify(data);
        }
      }
      message.error(errMsg);
    } finally {
      setIsSavingProduct(false);
    }
  };

  // Variant generator builder helper
  const handleBulkGenerateVariants = () => {
    const activeOptions = Object.entries(variantBuilderOptions).filter(([k, v]) => v && v.length > 0);
    
    if (activeOptions.length === 0) {
      message.warning("Select at least one option first.");
      return;
    }
    
    // Generate Cartesian product
    const cartesian = (arrays: any[]) => arrays.reduce((a, b) => a.flatMap((d: any) => b.map((e: any) => [d, e].flat())));
    
    const optionArrays = activeOptions.map(([code, values]) => values.map(v => ({ code, val: v })));
    
    let combinations: any[] = [];
    if (optionArrays.length === 1) {
       combinations = optionArrays[0].map(item => [item]);
    } else {
       combinations = cartesian(optionArrays);
    }
    
    const newVariants: any[] = [];
    
    combinations.forEach((combo) => {
      const attrs: any = {};
      const parts: string[] = [];
      
      combo.forEach((item: any) => {
         attrs[item.code] = item.val;
         parts.push(String(item.val).toUpperCase());
      });
      
      let baseSku = productForm.getFieldValue("sku");
      if (!baseSku) {
        const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
        const namePrefix = (productForm.getFieldValue("name") || "PROD").substring(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, "");
        baseSku = `${namePrefix}-${randomSuffix}`;
        productForm.setFieldsValue({ sku: baseSku });
      }
      
      const genSku = `${baseSku}-${parts.join("-")}`;
      
      // Prevent duplicate mapping combo
      const exists = variantsList.some(v => {
        const vKeys = Object.keys(v.attributes);
        const aKeys = Object.keys(attrs);
        if (vKeys.length !== aKeys.length) return false;
        return aKeys.every(k => v.attributes[k] === attrs[k]);
      });
      
      if (!exists) {
        newVariants.push({
          sku: genSku,
          purchase_price: 0,
          selling_price: productForm.getFieldValue("base_price") || 0,
          is_active: true,
          attributes: attrs
        });
      }
    });

    setVariantsList([...variantsList, ...newVariants]);
    message.success(`Generated ${newVariants.length} variant combinations.`);
  };

  // Handle Attribute creation/edit
  const handleAttributeSubmit = async (values: any) => {
    try {
      const token = getAuthToken();
      let finalChoices: string[] = [];
      let finalChoiceMetadata: Record<string, string> = {};
      
      if (values.choices_list && Array.isArray(values.choices_list)) {
        values.choices_list.forEach((c: any) => {
          if (c && c.value) {
            const valStr = c.value.trim();
            finalChoices.push(valStr);
            if (c.meta) {
               finalChoiceMetadata[valStr] = c.meta.trim();
            }
          }
        });
      } else if (values.choices && typeof values.choices === 'string') {
        finalChoices = values.choices.split(",").map((s: string) => s.trim()).filter((s: string) => s);
      } else if (values.choices && Array.isArray(values.choices)) {
        finalChoices = values.choices;
      }

      const payload = {
        ...values,
        code: values.code.toLowerCase().trim(),
        choices: finalChoices,
        choice_metadata: finalChoiceMetadata
      };
      delete payload.choices_list;
      if (editingAttribute) {
        await axios.put(`${API_URL}/attributes/${editingAttribute.id}`, payload, { headers: { Authorization: `Bearer ${token}` } });
      } else {
        await axios.post(`${API_URL}/attributes`, payload, { headers: { Authorization: `Bearer ${token}` } });
      }
      message.success("Attribute saved successfully!");
      setIsAttributeModalOpen(false);
      attributeForm.resetFields();
      loadMetadata();
    } catch (err: any) {
      const data = err.response?.data;
      let errMsg = "Failed to save attribute.";
      if (data) {
        if (data.message) errMsg = data.message;
        else if (Array.isArray(data.detail)) {
          errMsg = data.detail.map((d: any) => `${d.loc.join('.')}: ${d.msg}`).join(', ');
        } else if (typeof data.detail === 'string') {
          errMsg = data.detail;
        } else {
          errMsg = JSON.stringify(data);
        }
      }
      message.error(errMsg);
    }
  };

  // Generic CRUD Handlers
  const handleGenericSubmit = async (endpoint: string, values: any, setModalOpen: any, form: any, editingItem: any) => {
    try {
      const token = getAuthToken();
      if (editingItem) {
        await axios.put(`${API_URL}${endpoint}/${editingItem.id}`, values, { headers: { Authorization: `Bearer ${token}` } });
      } else {
        await axios.post(`${API_URL}${endpoint}`, values, { headers: { Authorization: `Bearer ${token}` } });
      }
      message.success("Saved successfully!");
      setModalOpen(false);
      form.resetFields();
      loadMetadata();
    } catch (err: any) {
      const data = err.response?.data;
      let errMsg = "Failed to save.";
      if (data) {
        if (data.message) errMsg = data.message;
        else if (Array.isArray(data.detail)) {
          errMsg = data.detail.map((d: any) => `${d.loc.join('.')}: ${d.msg}`).join(', ');
        } else if (typeof data.detail === 'string') {
          errMsg = data.detail;
        } else {
          errMsg = JSON.stringify(data);
        }
      }
      message.error(errMsg);
    }
  };

  const handleGenericDelete = async (endpoint: string) => {
    try {
      const token = getAuthToken();
      await axios.delete(`${API_URL}${endpoint}`, { headers: { Authorization: `Bearer ${token}` } });
      message.success("Deleted successfully!");
      loadMetadata();
    } catch (err: any) {
      message.error(err.response?.data?.detail || err.response?.data?.message || "Failed to delete.");
    }
  };

  const handleCategorySubmit = async (values: any) => {
    try {
      const token = getAuthToken();
      let catId = editingCategory?.id;
      
      // Save basic info
      if (editingCategory) {
        await axios.put(`${API_URL}/categories/${editingCategory.id}`, values, { headers: { Authorization: `Bearer ${token}` } });
      } else {
        const res = await axios.post(`${API_URL}/categories`, values, { headers: { Authorization: `Bearer ${token}` } });
        catId = res.data.id;
      }
      
      // Upload image if selected
      if (categoryImage && catId) {
        const formData = new FormData();
        formData.append("file", categoryImage);
        await axios.post(`${API_URL}/categories/${catId}/image`, formData, {
          headers: {
            "Content-Type": "multipart/form-data",
            Authorization: `Bearer ${token}`
          }
        });
      }
      
      message.success("Category saved successfully!");
      setIsCategoryModalOpen(false);
      categoryForm.resetFields();
      setCategoryImage(null);
      loadMetadata();
    } catch (err: any) {
      message.error(err.response?.data?.message || err.response?.data?.detail || "Failed to save category.");
    }
  };
  const handleBrandSubmit = (values: any) => handleGenericSubmit("/brands", values, setIsBrandModalOpen, brandForm, editingBrand);
  const handleSizeSubmit = (values: any) => {
    const tables = values.tables?.map((t: any) => ({
      name: t.name || "Size Guide",
      headers: typeof t.headers === 'string' ? t.headers.split(",").map((s: string) => s.trim()) : t.headers,
      rows: typeof t.rows === 'string' ? t.rows.split("\n").filter((r: string) => r.trim() !== "").map((r: string) => r.split(",").map((s: string) => s.trim())) : t.rows
    })) || [];
    
    const payload = {
      name: values.name,
      headers: tables[0]?.headers || [],
      rows: tables[0]?.rows || [],
      tables
    };
    
    handleGenericSubmit("/templates/size", payload, setIsSizeModalOpen, sizeForm, editingSize);
  };
  const handleCareSubmit = (values: any) => handleGenericSubmit("/templates/care", values, setIsCareModalOpen, careForm, editingCare);

  // Client-side sample CSV generation and download
  const downloadSampleCsv = () => {
    const headers = [
      "Product Name",
      "SKU",
      "Product Type",
      "Short Description",
      "Description",
      "Base Price",
      "Category",
      "Subcategory",
      "Brand",
      "image url",
      "Variant SKU",
      "Variant Image Url",
      "Variant Price",
      "Variant Color",
      "Variant Size"
    ];
    const rows = [
      ["GHOST INK", "SKU-495ED1", "variable", "sa", "asas", "799", "Bottom Wear", "Printed Baggy Joggers", "Poshplex", "1781024294094.webp", "SKU-476D88, SKU-FA04FA, SKU-BA50EA", "1781024294094.webp, 17810242940s94.webp, 178d1024294094.webp", "799, 799, 799", "Black, Black, Black", "M, L, XL"]
    ];

    // Build standard CSV string format
    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    csvContent += headers.join(",") + "\n";
    rows.forEach(r => {
      csvContent += r.map(val => `"${val.replace(/"/g, '""')}"`).join(",") + "\n";
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "poshplex_bulk_products_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    message.success("Sample CSV template downloaded successfully!");
  };

  const handleCsvUpload = (file: any) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
      if (lines.length === 0) {
        message.error("CSV file is empty.");
        return;
      }

      const parseLine = (line: string) => {
        const result = [];
        let current = "";
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          if (char === '"') {
            inQuotes = !inQuotes;
          } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = "";
          } else {
            current += char;
          }
        }
        result.push(current.trim());
        return result;
      };

      const headers = parseLine(lines[0]);
      const rows = lines.slice(1).map(parseLine);
      setParsedCsvData({ headers, rows });
      message.success("CSV file parsed successfully! Configure column mapping below.");
    };
    reader.readAsText(file);
  };

  const getMappedValue = (row: string[], colName: string) => {
    if (!colName || !parsedCsvData) return "";
    const idx = parsedCsvData.headers.indexOf(colName);
    return idx !== -1 ? row[idx] : "";
  };

  const getMatchedCategoryId = (catName: string, subcatName?: string) => {
    if (subcatName) {
      const match = flatCategories.find(c => c.name.toLowerCase().includes(subcatName.trim().toLowerCase()));
      if (match) return match.id;
    }
    if (catName) {
      const match = flatCategories.find(c => c.name.toLowerCase().includes(catName.trim().toLowerCase()));
      if (match) return match.id;
    }
    return null;
  };

  const getMatchedBrandId = (brandName: string) => {
    if (!brandName) return null;
    const match = brands.find(b => b.name.toLowerCase() === brandName.trim().toLowerCase());
    return match ? match.id : null;
  };

  const resolveCategory = async (catName: string, subcatName?: string) => {
    const token = getAuthToken();
    let matchedId = getMatchedCategoryId(catName, subcatName);
    if (matchedId) return matchedId;

    if (catName) {
      try {
        const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const res = await axios.post(`${API_URL}/categories`, { name: catName, slug }, {
          headers: { Authorization: `Bearer ${token}` }
        });
        await loadMetadata();
        return res.data.id;
      } catch (err) {
        console.error("Auto category creation failed", err);
      }
    }
    return defaultSettings.category_id || null;
  };

  const resolveBrand = async (brandName: string) => {
    const token = getAuthToken();
    let matchedId = getMatchedBrandId(brandName);
    if (matchedId) return matchedId;

    if (brandName) {
      try {
        const slug = brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const res = await axios.post(`${API_URL}/brands`, { name: brandName, slug }, {
          headers: { Authorization: `Bearer ${token}` }
        });
        await loadMetadata();
        return res.data.id;
      } catch (err) {
        console.error("Auto brand creation failed", err);
      }
    }
    return defaultSettings.brand_id || null;
  };

  const previewRows = parsedCsvData
    ? parsedCsvData.rows.map((row, rowIdx) => {
        const name = getMappedValue(row, columnMapping.name);
        const sku = getMappedValue(row, columnMapping.sku);
        const product_type = getMappedValue(row, columnMapping.product_type) || defaultSettings.product_type || "simple";
        const short_description = getMappedValue(row, columnMapping.short_description);
        const description = getMappedValue(row, columnMapping.description);
        const base_price_str = getMappedValue(row, columnMapping.base_price);
        const base_price = base_price_str ? parseFloat(base_price_str) : 0;
        
        const category = getMappedValue(row, columnMapping.category);
        const subcategory = getMappedValue(row, columnMapping.subcategory);
        const brand = getMappedValue(row, columnMapping.brand);
        const image_url = getMappedValue(row, columnMapping.image_url);

        const variant_sku = getMappedValue(row, columnMapping.variant_sku);
        const variant_image_url = getMappedValue(row, columnMapping.variant_image_url);
        const variant_price_str = getMappedValue(row, columnMapping.variant_price);
        const variant_price = variant_price_str || "";
        const variant_size = getMappedValue(row, columnMapping.variant_size);
        const variant_color = getMappedValue(row, columnMapping.variant_color);

        return {
          key: rowIdx,
          name,
          sku,
          product_type,
          short_description,
          description,
          base_price,
          category,
          subcategory,
          brand,
          image_url,
          variant_sku,
          variant_image_url,
          variant_price,
          variant_size,
          variant_color
        };
      })
    : [];

  const executeBulkImport = async () => {
    if (previewRows.length === 0) return;
    setImportLoading(true);
    setImportProgress({ current: 0, total: previewRows.length });
    const token = getAuthToken();

    const groups: Record<string, typeof previewRows> = {};
    previewRows.forEach((row) => {
      const key = row.sku || row.name;
      if (key) {
        if (!groups[key]) groups[key] = [];
        groups[key].push(row);
      }
    });

    const groupKeys = Object.keys(groups);
    let successCount = 0;
    let failCount = 0;
    let processedRows = 0;

    for (let k = 0; k < groupKeys.length; k++) {
      const key = groupKeys[k];
      const rows = groups[key];
      const firstRow = rows[0];

      if (!firstRow.name) {
        failCount += rows.length;
        processedRows += rows.length;
        setImportProgress({ current: processedRows, total: previewRows.length });
        continue;
      }

      try {
        const resolvedCategoryId = await resolveCategory(firstRow.category, firstRow.subcategory);
        const category_ids = resolvedCategoryId ? [resolvedCategoryId] : [];
        const resolvedBrandId = await resolveBrand(firstRow.brand);

        const variants: any[] = [];
        if (firstRow.product_type === "variable") {
          rows.forEach((r) => {
            const skus = r.variant_sku ? r.variant_sku.split(",").map((s: string) => s.trim()).filter((s: string) => s) : [];
            const prices = r.variant_price ? String(r.variant_price).split(",").map((s: string) => s.trim()).filter((s: string) => s) : [];
            const sizes = r.variant_size ? r.variant_size.split(",").map((s: string) => s.trim()).filter((s: string) => s) : [];
            const colors = r.variant_color ? r.variant_color.split(",").map((s: string) => s.trim()).filter((s: string) => s) : [];
            const images = r.variant_image_url ? r.variant_image_url.split(",").map((s: string) => {
              const url = s.trim();
              return (url && !url.startsWith("http")) ? `${(import.meta.env.VITE_SERVER_URL || (window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:8000'))}/media/${url}` : url;
            }).filter((s: string) => s) : [];

            if (skus.length > 0) {
              skus.forEach((sku: string, index: number) => {
                const attrs: Record<string, string> = {};
                if (sizes[index]) attrs["size"] = sizes[index];
                else if (sizes[0]) attrs["size"] = sizes[0]; // fallback

                if (colors[index]) attrs["color"] = colors[index];
                else if (colors[0]) attrs["color"] = colors[0]; // fallback

                let vPrice = r.base_price || 0;
                if (prices[index]) vPrice = parseFloat(prices[index]);
                else if (prices[0]) vPrice = parseFloat(prices[0]);

                let vImage = null;
                if (images[index]) vImage = images[index];
                else if (images[0]) vImage = images[0];

                variants.push({
                  sku: sku,
                  purchase_price: 0,
                  selling_price: vPrice,
                  is_active: true,
                  attributes: attrs,
                  variant_image_url: vImage
                });
              });
            } else {
              // fallback if no SKUs provided but variable is selected
              const attrs: Record<string, string> = {};
              if (r.variant_size) attrs["size"] = r.variant_size.split(",")[0].trim();
              if (r.variant_color) attrs["color"] = r.variant_color.split(",")[0].trim();
              
              let vPrice = r.base_price || 0;
              if (r.variant_price) vPrice = parseFloat(String(r.variant_price).split(",")[0].trim()) || vPrice;
              
              let vImage = r.variant_image_url ? r.variant_image_url.split(",")[0].trim() : null;
              if (vImage && !vImage.startsWith("http")) vImage = `${(import.meta.env.VITE_SERVER_URL || (window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:8000'))}/media/${vImage}`;

              variants.push({
                sku: `VAR-${Math.random().toString(36).substring(2, 10).toUpperCase()}`,
                purchase_price: 0,
                selling_price: vPrice,
                is_active: true,
                attributes: attrs,
                variant_image_url: vImage
              });
            }
          });
        } else {
          variants.push({
            sku: firstRow.sku || `VAR-${Math.random().toString(36).substring(2, 10).toUpperCase()}`,
            purchase_price: 0,
            selling_price: firstRow.base_price || 0,
            is_active: true,
            attributes: {}
          });
        }

        let mainImageUrl = firstRow.image_url ? firstRow.image_url.trim() : null;
        if (mainImageUrl && !mainImageUrl.startsWith("http")) {
          mainImageUrl = `${(import.meta.env.VITE_SERVER_URL || (window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:8000'))}/media/${mainImageUrl}`;
        }
        const image_urls = mainImageUrl ? [mainImageUrl] : [];

        const payload = {
          name: firstRow.name,
          sku: firstRow.sku || null,
          product_type: firstRow.product_type,
          short_description: firstRow.short_description || "",
          description: firstRow.description || "",
          is_active: true,
          is_featured: false,
          base_price: firstRow.base_price || 0,
          brand_id: resolvedBrandId,
          category_ids,
          variants,
          image_urls
        };

        const existingProduct = products.find(p => p.sku && firstRow.sku && p.sku.trim().toLowerCase() === firstRow.sku.trim().toLowerCase());

        if (existingProduct) {
          const updatedVariants = variants.map(v => {
            const matchedVar = existingProduct.variants?.find((ev: any) => ev.sku === v.sku);
            return {
              ...v,
              id: matchedVar ? matchedVar.id : undefined
            };
          });
          
          await axios.put(`${API_URL}/products/${existingProduct.slug}`, {
            ...payload,
            variants: updatedVariants
          }, {
            headers: { Authorization: `Bearer ${token}` }
          });
        } else {
          await axios.post(`${API_URL}/products`, payload, {
            headers: { Authorization: `Bearer ${token}` }
          });
        }

        successCount += rows.length;
      } catch (err) {
        console.error("Failed to import product group", key, err);
        failCount += rows.length;
      }

      processedRows += rows.length;
      setImportProgress({ current: processedRows, total: previewRows.length });
    }

    message.success(`Bulk import completed: ${successCount} entries registered successfully, ${failCount} failed.`);
    setImportLoading(false);
    setParsedCsvData(null);
    setCsvFile(null);
    setColumnMapping({
      name: "",
      sku: "",
      product_type: "",
      short_description: "",
      description: "",
      base_price: "",
      category: "",
      subcategory: "",
      brand: "",
      image_url: "",
      variant_sku: "",
      variant_image_url: "",
      variant_price: "",
      variant_size: "",
      variant_color: ""
    });
    setImportProgress({ current: 0, total: 0 });
    fetchProducts();
  };

  // Columns structure for main table
  const mainColumns = [
    {
      title: "Main Image",
      dataIndex: "images",
      key: "images",
      width: 100,
      render: (images: any[]) => {
        const main = images?.find(img => img.is_main) || images?.[0];
        return main ? (
          <img src={main.url} alt="Main" style={{ width: 44, height: 44, objectFit: "cover", border: "1px solid var(--border-glass)" }} />
        ) : (
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>No Image</span>
        );
      }
    },
    { title: "SKU", dataIndex: "sku", key: "sku", width: 140 },
    { title: "Product Name", dataIndex: "name", key: "name", render: (text: string) => <b>{text}</b> },
    {
      title: "Type",
      dataIndex: "product_type",
      key: "product_type",
      width: 100,
      render: (type: string) => <Tag color={type === "variable" ? "purple" : "blue"}>{type?.toUpperCase()}</Tag>
    },
    {
      title: "Categories",
      dataIndex: "categories",
      key: "categories",
      render: (cats: any[]) => (
        <Space wrap>{cats?.map(c => <Tag key={c.id}>{c.name}</Tag>)}</Space>
      )
    },
    {
      title: "Status & Badges",
      key: "status",
      width: 180,
      render: (record: any) => (
        <Space wrap>
          {record.is_active ? (
            <Tag icon={<CheckCircleOutlined />} color="success">ACTIVE</Tag>
          ) : (
            <Tag icon={<CloseCircleOutlined />} color="default">INACTIVE</Tag>
          )}
          {record.is_featured && <Tag color="warning">FEATURED</Tag>}
          {record.is_sold_out && <Tag color="error">SOLD OUT</Tag>}
        </Space>
      )
    },
    {
      title: "Featured",
      key: "is_featured",
      width: 120,
      render: (record: any) => (
        <Switch
          checked={!!record.is_featured}
          checkedChildren="FEATURED"
          unCheckedChildren="NO"
          style={{ backgroundColor: record.is_featured ? "#faad14" : undefined }}
          onChange={(checked) => handleToggleFeatured(record.id, checked)}
        />
      )
    },
    {
      title: "Sold Out",
      key: "is_sold_out",
      width: 120,
      render: (record: any) => (
        <Switch
          checked={!!record.is_sold_out}
          checkedChildren="SOLD OUT"
          unCheckedChildren="AVAILABLE"
          style={{ backgroundColor: record.is_sold_out ? "#dc2626" : undefined }}
          onChange={(checked) => handleToggleSoldOut(record.id, checked)}
        />
      )
    },
    {
      title: "Pricing & Costing",
      key: "pricing",
      width: 160,
      render: (record: any) => {
        const isSimple = record.product_type === "simple";
        const variants = record.variants || [];

        if (isSimple) {
          const cost = record.purchase_price !== undefined && record.purchase_price !== null
            ? record.purchase_price
            : record.variants?.[0]?.purchase_price;
          const hasCost = cost !== null && cost !== undefined && Number(cost) > 0;
          return (
            <div>
              <div style={{ fontWeight: 600 }}>৳{Math.round(record.base_price || 0)}</div>
              {hasCost ? (
                <div style={{ fontSize: 11, color: "#10b981" }}>
                  Cost: ৳{Math.round(Number(cost))}
                </div>
              ) : (
                <Tag color="error" style={{ fontSize: 10, padding: "0 4px", lineHeight: "16px" }}>
                  NO COST
                </Tag>
              )}
            </div>
          );
        } else {
          const prices = variants.map((v: any) => v.selling_price) || [];
          const min = prices.length ? Math.min(...prices) : 0;
          const missingVariants = variants.filter((v: any) => v.is_active && (v.purchase_price === undefined || v.purchase_price === null || Number(v.purchase_price) <= 0));
          const allMissing = missingVariants.length === variants.length || variants.length === 0;

          return (
            <div>
              <div style={{ fontWeight: 600 }}>Min: ৳{Math.round(min)}</div>
              {missingVariants.length === 0 && variants.length > 0 ? (
                <div style={{ fontSize: 11, color: "#10b981" }}>
                  ✓ All {variants.length} Var Costed
                </div>
              ) : allMissing ? (
                <Tag color="error" style={{ fontSize: 10, padding: "0 4px", lineHeight: "16px" }}>
                  NO COST
                </Tag>
              ) : (
                <Tooltip title={`${missingVariants.length} of ${variants.length} variants are missing costing price`}>
                  <Tag color="warning" style={{ fontSize: 10, padding: "0 4px", lineHeight: "16px" }}>
                    {missingVariants.length} Var Missing Cost
                  </Tag>
                </Tooltip>
              )}
            </div>
          );
        }
      }
    },
    {
      title: "Actions",
      key: "actions",
      width: 180,
      render: (record: any) => (
        <Space>
          <Tooltip title="Preview Storefront">
            <Button 
              type="text" 
              icon={<EyeOutlined />} 
              onClick={() => {
                const storeUrl = window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:3000';
                window.open(`${storeUrl}/product/${record.slug}`, "_blank");
              }} 
            />
          </Tooltip>
          <Button type="text" icon={<EditOutlined />} onClick={() => openEditModal(record)} />
          <Button type="text" icon={<CopyOutlined />} onClick={() => handleDuplicate(record.id)} />
          <Popconfirm title="Delete this product?" onConfirm={() => handleDelete(record.id)}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
        </Space>
      )
    }
  ];

  const getFlatCategories = (list: any[], prefix = ""): any[] => {
    let flat: any[] = [];
    list.forEach(c => {
      flat.push({ id: c.id, name: prefix + c.name });
      if (c.children && c.children.length) {
        flat = flat.concat(getFlatCategories(c.children, prefix + "— "));
      }
    });
    return flat;
  };
  const flatCategories = getFlatCategories(categories);

  const colorAttr = attributes.find(a => a.code.toLowerCase() === "color");
  const sizeAttr = attributes.find(a => a.code.toLowerCase() === "size");

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "var(--text-main)" }}>Product Catalog</h1>
          <Badge count={totalProducts} overflowCount={99999} color="var(--accent-cyan)" />
        </div>
        <p style={{ margin: "4px 0 0", color: "var(--text-muted)", fontSize: 13 }}>Manage streetwear drop entries, configure variants, and upload spreadsheets.</p>
      </div>

      <Tabs activeKey={activeTab} onChange={setActiveTab} type="card" items={[
        
        /* TAB 1: Product Listings */
        { label: <span><BuildOutlined /> Drop Listings</span>, key: "1", children: (
          <Card
            title={
              <Space wrap size="small">
                <DebouncedSearchInput
                  placeholder="Search Name or SKU..."
                  onSearch={setSearchText}
                  style={{ width: "min(220px, 100%)", minWidth: 140, borderRadius: 0 }}
                />
                <Select
                  placeholder="Category Filter"
                  allowClear
                  onChange={setFilterCategory}
                  style={{ minWidth: 130, flex: "1 1 130px" }}
                >
                  {flatCategories.map((c: any) => <Select.Option key={c.id} value={c.id}>{c.name}</Select.Option>)}
                </Select>
                <Select
                  placeholder="Brand Filter"
                  allowClear
                  onChange={setFilterBrand}
                  style={{ minWidth: 120, flex: "1 1 120px" }}
                >
                  {brands.map((b: any) => <Select.Option key={b.id} value={b.id}>{b.name}</Select.Option>)}
                </Select>
                <Select
                  placeholder="Status Filter"
                  allowClear
                  onChange={setFilterStatus}
                  style={{ minWidth: 120, flex: "1 1 120px" }}
                >
                  <Select.Option value={true}>Active</Select.Option>
                  <Select.Option value={false}>Inactive</Select.Option>
                </Select>
                <Select
                  placeholder="Costing Price"
                  allowClear
                  onChange={setFilterCosting}
                  style={{ minWidth: 160, flex: "1 1 160px" }}
                >
                  <Select.Option value={true}>
                    <span style={{ color: "#10b981", fontWeight: 600 }}>✓ Costing Added</span>
                  </Select.Option>
                  <Select.Option value={false}>
                    <span style={{ color: "#ef4444", fontWeight: 600 }}>⚠️ Costing Missing / Not Added</span>
                  </Select.Option>
                </Select>
              </Space>
            }
            extra={
              <Space wrap size="small">
                {selectedRowKeys.length > 0 && (
                  <Space wrap size="small">
                    <Button onClick={() => handleBulkStatusUpdate(true)}>Activate</Button>
                    <Button onClick={() => handleBulkStatusUpdate(false)}>Deactivate</Button>
                    <Button danger onClick={handleBulkDelete}>Delete</Button>
                  </Space>
                )}
                <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal} style={{ borderRadius: 0 }}>
                  Create Drop Entry
                </Button>
              </Space>
            }
          >
            <style>{`
              .posh-drop-8col-grid {
                display: grid;
                grid-template-columns: repeat(8, minmax(0, 1fr));
                gap: 8px;
                margin-bottom: 16px;
              }
              @media (max-width: 1750px) {
                .posh-drop-8col-grid {
                  grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
                }
              }
              @media (max-width: 1350px) {
                .posh-drop-8col-grid {
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                }
              }
              @media (max-width: 900px) {
                .posh-drop-8col-grid {
                  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                  gap: 6px !important;
                }
                .posh-product-card { padding: 5px !important; }
                .posh-product-card-name { font-size: 11px !important; line-height: 14px !important; }
                .posh-product-card-meta { font-size: 9px !important; }
                .posh-product-card-price span { font-size: 11.5px !important; }
              }
            `}</style>

            {/* View Mode & Selection Toolbar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12, background: "rgba(255,255,255,0.02)", padding: "6px 10px", borderRadius: 4, border: "1px solid rgba(255,255,255,0.06)" }}>
              <Space size="middle">
                <Checkbox
                  checked={products.length > 0 && products.every(p => selectedRowKeys.includes(p.id))}
                  indeterminate={products.some(p => selectedRowKeys.includes(p.id)) && !products.every(p => selectedRowKeys.includes(p.id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const pageIds = products.map(p => p.id);
                      setSelectedRowKeys(prev => Array.from(new Set([...prev, ...pageIds])));
                    } else {
                      const pageIds = new Set(products.map(p => p.id));
                      setSelectedRowKeys(prev => prev.filter(id => !pageIds.has(id as number)));
                    }
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 500 }}>Select All on Page ({products.length})</span>
                </Checkbox>
                {selectedRowKeys.length > 0 && (
                  <span style={{ fontSize: 12, color: "#a855f7", fontWeight: 600 }}>
                    {selectedRowKeys.length} selected
                  </span>
                )}
              </Space>

              <Space size="small">
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>View:</span>
                <Segmented
                  size="small"
                  value={viewMode}
                  onChange={(val: any) => setViewMode(val)}
                  options={[
                    { value: "grid", icon: <AppstoreOutlined />, label: "8-Col Grid" },
                    { value: "table", icon: <BarsOutlined />, label: "List View" }
                  ]}
                />
              </Space>
            </div>

            {viewMode === "grid" ? (
              loading && products.length === 0 ? (
                <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-muted)" }}>
                  Loading streetwear drops...
                </div>
              ) : products.length === 0 ? (
                <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-muted)" }}>
                  No drop products found matching current filters.
                </div>
              ) : (
                <>
                  <div className="posh-drop-8col-grid">
                    {products.map((record) => (
                      <ProductGridCard
                        key={record.id}
                        product={record}
                        isSelected={selectedRowKeys.includes(record.id)}
                        onSelect={(id, checked) => {
                          setSelectedRowKeys(prev => checked ? [...prev, id] : prev.filter(k => k !== id));
                        }}
                        onToggleFeatured={handleToggleFeatured}
                        onToggleSoldOut={handleToggleSoldOut}
                        onPreview={(slug) => {
                          const storeUrl = window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:3000';
                          window.open(`${storeUrl}/product/${slug}`, "_blank");
                        }}
                        onEdit={openEditModal}
                        onDuplicate={handleDuplicate}
                        onDelete={handleDelete}
                      />
                    ))}
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                    <Pagination
                      current={currentPage}
                      pageSize={pageSize}
                      total={totalProducts}
                      showSizeChanger={true}
                      pageSizeOptions={["16", "24", "32", "48", "64"]}
                      showTotal={(total, range) => `${range[0]}-${range[1]} of ${total} drops`}
                      onChange={(page, size) => {
                        setCurrentPage(page);
                        setPageSize(size || 24);
                      }}
                    />
                  </div>
                </>
              )
            ) : (
              <Table scroll={{ x: 'max-content' }}
                rowSelection={{
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys)
                }}
                dataSource={products}
                columns={mainColumns}
                rowKey="id"
                loading={loading}
                pagination={{
                  current: currentPage,
                  pageSize: pageSize,
                  total: totalProducts,
                  showSizeChanger: true,
                  pageSizeOptions: ["16", "24", "32", "48", "64"],
                  onChange: (page, size) => {
                    setCurrentPage(page);
                    setPageSize(size || 24);
                  }
                }}
              />
            )}
          </Card>
        ) },

        /* TAB: Featured List (Homepage Featured Drops Drag & Drop Sequence) */
        {
          label: (
            <span>
              <StarFilled style={{ color: "#faad14", marginRight: 6 }} />
              Featured List
              {featuredProducts.length > 0 && (
                <Badge
                  count={featuredProducts.length}
                  style={{ backgroundColor: "#7c3aed", marginLeft: 6 }}
                />
              )}
            </span>
          ),
          key: "featured",
          children: (
            <Card
              title={
                <Space direction="vertical" size={2}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>Homepage Featured Drops Sequence</span>
                    <Tag color="gold" icon={<StarFilled />}>LIVE STOREFRONT ORDER</Tag>
                  </div>
                  <span style={{ fontSize: 12, color: "var(--text-muted, #9ca3af)", fontWeight: "normal" }}>
                    Drag & drop products using the mouse to prioritize which drop appears #1, #2, #3 on the homepage. Changes auto-save instantly.
                  </span>
                </Space>
              }
              extra={
                <Space>
                  <Button
                    icon={<ReloadOutlined spin={featuredLoading} />}
                    onClick={fetchFeaturedProducts}
                    disabled={featuredLoading}
                  >
                    Refresh
                  </Button>
                  <Button
                    type="primary"
                    loading={isSavingFeaturedOrder}
                    onClick={() => saveFeaturedOrder(featuredProducts)}
                    style={{ borderRadius: 0, background: "#7c3aed", borderColor: "#7c3aed" }}
                  >
                    {isSavingFeaturedOrder ? "Saving..." : "Save Order"}
                  </Button>
                </Space>
              }
            >
              {featuredLoading && featuredProducts.length === 0 ? (
                <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                  Loading featured products...
                </div>
              ) : featuredProducts.length === 0 ? (
                <Alert
                  type="info"
                  showIcon
                  message="No Featured Products"
                  description={
                    <span>
                      You currently have no products marked as featured. Go to the <b>Drop Listings</b> tab to toggle <b>FEATURED</b> on any product, or edit a product and enable <b>Homepage Featured</b>.
                    </span>
                  }
                  style={{ margin: "20px 0" }}
                />
              ) : (
                <DndContext
                  sensors={featuredSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleFeaturedDragEnd}
                >
                  <SortableContext
                    items={featuredProducts.map(p => p.id)}
                    strategy={rectSortingStrategy}
                  >
                    <div style={{ width: "100%", padding: "8px 0" }}>
                      <div className="posh-featured-grid">
                        {featuredProducts.map((prod, idx) => (
                          <SortableFeaturedCard
                            key={prod.id}
                            product={prod}
                            index={idx}
                            onRemove={(id) => handleToggleFeatured(id, false)}
                            onPreview={(slug) => {
                              const storeUrl = window.location.hostname === 'admin.poshplexbd.com' ? 'https://poshplexbd.com' : 'http://localhost:3000';
                              window.open(`${storeUrl}/product/${slug}`, "_blank");
                            }}
                            onEdit={(prodToEdit) => openEditModal(prodToEdit)}
                          />
                        ))}
                      </div>
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </Card>
          )
        },

        /* TAB 2: Categories tree hierarchy */
        { label: <span><FolderOpenOutlined /> Structure Tree</span>, key: "2", children: (
          <Card 
            title={
              <Space>
                <span>Structural Categories Tree</span>
                <Tag color="purple" style={{ fontSize: 11, borderRadius: 4, border: "none" }}>
                  <HolderOutlined style={{ marginRight: 4 }} /> Drag & Drop Reordering
                </Tag>
              </Space>
            }
            extra={
              <Space>
                <Button icon={<ReloadOutlined />} onClick={loadMetadata} style={{ borderRadius: 0 }}>
                  Refresh
                </Button>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingCategory(null); categoryForm.resetFields(); categoryForm.setFieldsValue({ is_active: true, listing_order: 0, is_highlighted: false, highlight_color: "#e11d48", highlight_label: "" }); setIsCategoryModalOpen(true); }} style={{ borderRadius: 0 }}>
                  Create Category
                </Button>
              </Space>
            }
          >
            {treeData.length ? (
              <Tree
                showLine
                draggable
                blockNode
                defaultExpandAll
                treeData={treeData}
                onDrop={handleTreeDrop}
                style={{ background: "transparent", color: "var(--text-main)", fontSize: 15 }}
              />
            ) : (
              <span style={{ color: "var(--text-muted)" }}>No Category configurations defined.</span>
            )}
          </Card>
        ) },

        /* TAB 3: Attributes Setup */
        { label: <span><TagsOutlined /> Specification Attributes</span>, key: "3", children: (
          <Card
            title="Global Attributes Configuration"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setIsAttributeModalOpen(true)} style={{ borderRadius: 0 }}>
                Define Attribute
              </Button>
            }
          >
            <Table scroll={{ x: 'max-content' }}
              dataSource={attributes}
              rowKey="id"
              columns={[
                { title: "Label", dataIndex: "name", key: "name" },
                { title: "Code", dataIndex: "code", key: "code", render: (code: string) => <code>{code}</code> },
                { title: "Type", dataIndex: "type", key: "type", render: (t, r: any) => <Space><Tag color="blue">{t?.toUpperCase()}</Tag>{r.display_style && r.display_style !== 'text' && <Tag color="cyan">{r.display_style.toUpperCase()}</Tag>}</Space> },
                { title: "Choices", dataIndex: "choices", key: "choices", render: (choices: string[]) => choices?.join(", ") || "-" },
                {
                  title: "Actions",
                  key: "actions",
                  width: 120,
                  render: (record: any) => (
                    <Space>
                      <Button type="text" icon={<EditOutlined />} onClick={() => openEditAttribute(record)} />
                      <Popconfirm title="Delete this attribute?" onConfirm={() => handleGenericDelete(`/attributes/${record.id}`)}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                    </Space>
                  )
                }
              ]}
            />
          </Card>
        ) },

        /* TAB 4: Spreadsheet CSV Import (Super Admin Only) */
        ...(isSuperUser ? [{
          label: <span><UploadOutlined /> Excel / CSV Bulk Import</span>,
          key: "4",
          children: (
            <Card title="Spreadsheet Inventory Uploader">
            {!parsedCsvData ? (
              <div>
                <Alert
                  message="Bulk CSV Import Guide & Template"
                  description="Upload your catalog items in bulk using a structured CSV file. The template supports both simple and variable products, including variant SKU pricing, image URLs, and size/color details. We recommend downloading our official sample template below to see the correct format."
                  type="info"
                  showIcon
                  style={{ marginBottom: 20 }}
                  action={
                    <Button size="small" type="primary" onClick={downloadSampleCsv} style={{ borderRadius: 0 }}>
                      Download CSV Template
                    </Button>
                  }
                />

                <Upload.Dragger
                  beforeUpload={(file) => {
                    handleCsvUpload(file);
                    return false;
                  }}
                  multiple={false}
                  showUploadList={false}
                  accept=".csv"
                >
                  <p className="ant-upload-drag-icon">
                    <UploadOutlined style={{ fontSize: 40, color: "var(--accent-purple)" }} />
                  </p>
                  <p className="ant-upload-text">Click or drag CSV file here to start column mapping</p>
                </Upload.Dragger>
              </div>
            ) : (
              <div>
                <Alert
                  message="Column Mapping Configuration"
                  description="Select which CSV headers correspond to the required Product Catalog parameters. The preview table below will dynamically update to show how the products will be imported."
                  type="warning"
                  showIcon
                  style={{ marginBottom: 20 }}
                  action={
                    <Button size="small" onClick={() => setParsedCsvData(null)}>
                      Upload Different File
                    </Button>
                  }
                />

                <Card type="inner" title="Field Alignment Mapping" style={{ marginBottom: 24 }}>
                  <Row gutter={[16, 16]}>
                    <Col span={8}>
                      <Form.Item label="Product Name (Required)" required>
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.name}
                          onChange={(val) => setColumnMapping({ ...columnMapping, name: val })}
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="SKU" required>
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.sku}
                          onChange={(val) => setColumnMapping({ ...columnMapping, sku: val })}
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Product Type" required>
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.product_type}
                          onChange={(val) => setColumnMapping({ ...columnMapping, product_type: val })}
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={[16, 16]}>
                    <Col span={8}>
                      <Form.Item label="Base Price" required>
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.base_price}
                          onChange={(val) => setColumnMapping({ ...columnMapping, base_price: val })}
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Short Description">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.short_description}
                          onChange={(val) => setColumnMapping({ ...columnMapping, short_description: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Full Description">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.description}
                          onChange={(val) => setColumnMapping({ ...columnMapping, description: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={[16, 16]}>
                    <Col span={8}>
                      <Form.Item label="Category">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.category}
                          onChange={(val) => setColumnMapping({ ...columnMapping, category: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Subcategory">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.subcategory}
                          onChange={(val) => setColumnMapping({ ...columnMapping, subcategory: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Brand">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.brand}
                          onChange={(val) => setColumnMapping({ ...columnMapping, brand: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={[16, 16]}>
                    <Col span={12}>
                      <Form.Item label="Product Main Image URL">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.image_url}
                          onChange={(val) => setColumnMapping({ ...columnMapping, image_url: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider style={{ margin: "12px 0" }}>Variant-Specific Configurations</Divider>

                  <Row gutter={[16, 16]}>
                    <Col span={8}>
                      <Form.Item label="Variant SKU">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.variant_sku}
                          onChange={(val) => setColumnMapping({ ...columnMapping, variant_sku: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Variant Price">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.variant_price}
                          onChange={(val) => setColumnMapping({ ...columnMapping, variant_price: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Variant Image URL">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.variant_image_url}
                          onChange={(val) => setColumnMapping({ ...columnMapping, variant_image_url: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={[16, 16]}>
                    <Col span={12}>
                      <Form.Item label="Variant Color Option">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.variant_color}
                          onChange={(val) => setColumnMapping({ ...columnMapping, variant_color: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item label="Variant Size Option">
                        <Select
                          placeholder="Select CSV Column"
                          value={columnMapping.variant_size}
                          onChange={(val) => setColumnMapping({ ...columnMapping, variant_size: val })}
                          allowClear
                        >
                          {parsedCsvData.headers.map((h, idx) => (
                            <Select.Option key={idx} value={h}>{h}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider style={{ margin: "12px 0" }}>Fallback Defaults (When Mappings Are Empty)</Divider>

                  <Row gutter={[16, 16]}>
                    <Col span={8}>
                      <Form.Item label="Default Category">
                        <Select
                          placeholder="Select default category"
                          value={defaultSettings.category_id}
                          onChange={(val) => setDefaultSettings({ ...defaultSettings, category_id: val })}
                          allowClear
                        >
                          {flatCategories.map((c: any) => (
                            <Select.Option key={c.id} value={c.id}>{c.name}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Default Brand">
                        <Select
                          placeholder="Select default brand"
                          value={defaultSettings.brand_id}
                          onChange={(val) => setDefaultSettings({ ...defaultSettings, brand_id: val })}
                          allowClear
                        >
                          {brands.map((b: any) => (
                            <Select.Option key={b.id} value={b.id}>{b.name}</Select.Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Default Product Type">
                        <Select
                          placeholder="Select default type"
                          value={defaultSettings.product_type}
                          onChange={(val) => setDefaultSettings({ ...defaultSettings, product_type: val })}
                          allowClear
                        >
                          <Select.Option value="simple">Simple Product</Select.Option>
                          <Select.Option value="variable">Variable Product</Select.Option>
                        </Select>
                      </Form.Item>
                    </Col>
                  </Row>
                </Card>

                <Card title="Product Import Table Preview (Live Rearranged matches)" style={{ marginBottom: 24 }}>
                  <Table scroll={{ x: 'max-content' }}
                    dataSource={previewRows}
                    rowKey="key"
                    columns={[
                      { title: "Product Name", dataIndex: "name", key: "name", render: (t) => t || <span style={{ color: "red" }}>Missing Parameter</span> },
                      { title: "SKU", dataIndex: "sku", key: "sku", render: (t) => t || <span style={{ color: "orange" }}>No SKU (Auto-generated)</span> },
                      { title: "Type", dataIndex: "product_type", key: "product_type", render: (t) => <Tag color={t === "variable" ? "purple" : "blue"}>{String(t).toUpperCase()}</Tag> },
                      { title: "Base Price", dataIndex: "base_price", key: "base_price", render: (t) => `৳${Math.round(t || 0)}` },
                      { title: "Category", dataIndex: "category", key: "category", render: (t, r) => t || (r.subcategory ? `Sub: ${r.subcategory}` : "-") },
                      { title: "Brand", dataIndex: "brand", key: "brand", render: (t) => t || "-" },
                      { title: "Variant SKU", dataIndex: "variant_sku", key: "variant_sku", render: (t) => t || "-" },
                      { title: "Variant Options", key: "options", render: (record) => (record.variant_color || record.variant_size) ? `${record.variant_color || ""} ${record.variant_size || ""}` : "-" },
                      { title: "Variant Price", dataIndex: "variant_price", key: "variant_price", render: (t) => t ? `৳${Math.round(t)}` : "-" }
                    ]}
                    pagination={{ pageSize: 10 }}
                  />
                </Card>

                {importLoading && (
                  <div style={{ margin: "20px 0" }}>
                    <p style={{ fontWeight: 600 }}>Import Progress: {importProgress.current} / {importProgress.total} processed</p>
                    <div style={{ height: 10, background: "#f3f4f6", width: "100%", position: "relative", overflow: "hidden", marginBottom: 20 }}>
                      <div style={{
                        height: "100%",
                        background: "var(--accent-purple)",
                        width: `${(importProgress.current / importProgress.total) * 100}%`,
                        transition: "width 0.2s ease"
                      }} />
                    </div>
                  </div>
                )}

                <Button
                  type="primary"
                  onClick={executeBulkImport}
                  loading={importLoading}
                  style={{ borderRadius: 0 }}
                  disabled={previewRows.length === 0}
                >
                  Confirm and Import Products Catalog
                </Button>
              </div>
            )}
          </Card>
        )
      }] : []),

        /* TAB 5: Brands */
        { label: <span><TagsOutlined /> Brands</span>, key: "5", children: (
          <Card
            title="Brand Management"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingBrand(null); brandForm.resetFields(); setIsBrandModalOpen(true); }} style={{ borderRadius: 0 }}>
                Add Brand
              </Button>
            }
          >
            <Table scroll={{ x: 'max-content' }}
              dataSource={brands}
              rowKey="id"
              columns={[
                { title: "ID", dataIndex: "id", key: "id", width: 60 },
                { title: "Brand Name", dataIndex: "name", key: "name" },
                { title: "Slug", dataIndex: "slug", key: "slug" },
                {
                  title: "Actions",
                  key: "actions",
                  width: 120,
                  render: (record: any) => (
                    <Space>
                      <Button type="text" icon={<EditOutlined />} onClick={() => openEditBrand(record)} />
                      <Popconfirm title="Delete this brand?" onConfirm={() => handleGenericDelete(`/brands/${record.id}`)}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                    </Space>
                  )
                }
              ]}
            />
          </Card>
        ) },

        /* TAB 6: Size Guides */
        { label: <span><BuildOutlined /> Size Guides</span>, key: "6", children: (
          <Card
            title="Size Guide Templates"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingSize(null); sizeForm.resetFields(); setIsSizeModalOpen(true); }} style={{ borderRadius: 0 }}>
                Create Size Guide
              </Button>
            }
          >
            <Table scroll={{ x: 'max-content' }}
              dataSource={sizeTemplates}
              rowKey="id"
              columns={[
                { title: "ID", dataIndex: "id", key: "id", width: 60 },
                { title: "Template Name", dataIndex: "name", key: "name" },
                {
                  title: "Actions",
                  key: "actions",
                  width: 120,
                  render: (record: any) => (
                    <Space>
                      <Button type="text" icon={<EditOutlined />} onClick={() => openEditSize(record)} />
                      <Popconfirm title="Delete this size template?" onConfirm={() => handleGenericDelete(`/templates/size/${record.id}`)}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                    </Space>
                  )
                }
              ]}
            />
          </Card>
        ) },

        /* TAB 7: Wash & Care Templates */
        { label: <span><TagsOutlined /> Wash & Care Templates</span>, key: "7", children: (
          <Card
            title="Wash & Care Templates"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingCare(null); careForm.resetFields(); setIsCareModalOpen(true); }} style={{ borderRadius: 0 }}>
                Create Template
              </Button>
            }
          >
            <Table scroll={{ x: 'max-content' }}
              dataSource={careTemplates}
              rowKey="id"
              columns={[
                { title: "ID", dataIndex: "id", key: "id", width: 60 },
                { title: "Template Name", dataIndex: "name", key: "name" },
                {
                  title: "Actions",
                  key: "actions",
                  width: 120,
                  render: (record: any) => (
                    <Space>
                      <Button type="text" icon={<EditOutlined />} onClick={() => openEditCare(record)} />
                      <Popconfirm title="Delete this care template?" onConfirm={() => handleGenericDelete(`/templates/care/${record.id}`)}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                    </Space>
                  )
                }
              ]}
            />
          </Card>
        ) }
      ]} />

      {/* Unified Add / Edit Product Modal */}
      <Modal
        title={editingProduct ? "Edit Street Drop Entry" : "Create New Street Drop Entry"}
        open={isProductModalOpen}
        onCancel={() => setIsProductModalOpen(false)}
        width="min(900px, 96vw)"
        onOk={() => productForm.submit()}
        confirmLoading={isSavingProduct}
        styles={{ body: { paddingTop: 16 } }}
      >
        <Form form={productForm} onFinish={handleProductSubmit} layout="vertical">
          <Tabs defaultActiveKey="basic" type="line" items={[
          
          /* Tab A: Basic Information */
          { label: "Basic Info", key: "basic", children: (
              <>
              <Row gutter={[12, 12]}>
                <Col xs={24} sm={12}>
                  <Form.Item name="name" label="Product Name" rules={[{ required: true, message: "Please enter product name!" }]}>
                    <Input placeholder="e.g. Acid-Wash Oversized Heavy Tee" style={{ borderRadius: 0 }} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item name="sku" label="SKU Identifier (Auto-generated if empty)">
                    <Input placeholder="e.g. PP-TEE-ACID-BLK" style={{ borderRadius: 0 }} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={[12, 12]}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="product_type" label="Product Option Layout" rules={[{ required: true }]}>
                    <Select onChange={(val) => setProductType(val as any)}>
                      <Select.Option value="simple">Simple (Single Base Pricing)</Select.Option>
                      <Select.Option value="variable">Variable (Option combinations builder)</Select.Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col xs={8} sm={6} md={4}>
                  <Form.Item name="is_active" label="Storefront Active" valuePropName="checked">
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={8} sm={6} md={5}>
                  <Form.Item name="is_featured" label="Homepage Featured" valuePropName="checked">
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={8} sm={6} md={5}>
                  <Form.Item name="is_sold_out" label="Sold Out Status" valuePropName="checked">
                    <Switch checkedChildren="SOLD OUT" unCheckedChildren="AVAILABLE" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={4}>
                  <Form.Item name="listing_order" label="Listing Order" initialValue={0}>
                    <InputNumber style={{ width: '100%', borderRadius: 0 }} />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="short_description" label="Short Description (Above the fold teaser text)">
                <Input.TextArea placeholder="Enter primary streetwear specs highlights..." rows={2} style={{ borderRadius: 0 }} />
              </Form.Item>
              <Form.Item name="description" label="Full Rich Description">
                <Input.TextArea placeholder="Enter rich specifications details..." rows={4} style={{ borderRadius: 0 }} />
              </Form.Item>

              <Divider>Card Glow & Custom Badge</Divider>
              <div style={{ marginBottom: 12, fontSize: 12, color: "var(--text-muted)" }}>
                Highlight this product across all storefront grids (Home, Catalog, Related Products, Wishlist) with an animated Aura Frame glow and optional custom badge text.
              </div>
              <Row gutter={[12, 12]} align="middle">
                <Col xs={24} sm={7}>
                  <Form.Item name="is_glowing" label="Enable Card Glow" valuePropName="checked" initialValue={false}>
                    <Switch checkedChildren="GLOW ON" unCheckedChildren="OFF" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item name="glow_color" label="Glow Accent Color" initialValue="#e11d48">
                    <Input placeholder="#e11d48" style={{ borderRadius: 0 }} />
                  </Form.Item>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: -12, marginBottom: 12 }}>
                    {["#e11d48", "#7c3aed", "#0891b2", "#d97706", "#059669", "#db2777", "#b45309"].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => productForm.setFieldsValue({ glow_color: hex })}
                        aria-label={`Select color ${hex}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: hex,
                          border: "2px solid rgba(255,255,255,0.4)",
                          cursor: "pointer",
                          boxShadow: `0 0 8px ${hex}88`,
                        }}
                      />
                    ))}
                  </div>
                </Col>
                <Col xs={24} sm={9}>
                  <Form.Item name="badge_text" label="Custom Badge Text (optional)" initialValue="">
                    <Input maxLength={40} placeholder="e.g. ON SALE, LIMITED EDITION" style={{ borderRadius: 0 }} />
                  </Form.Item>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: -12, marginBottom: 12 }}>
                    {["ON SALE", "LIMITED EDITION", "NEW DROP", "BEST SELLER", "TRENDING", "HOT"].map((txt) => (
                      <Tag
                        key={txt}
                        style={{ cursor: "pointer", fontSize: 10, margin: 0 }}
                        onClick={() => productForm.setFieldsValue({ badge_text: txt })}
                      >
                        {txt}
                      </Tag>
                    ))}
                  </div>
                </Col>
              </Row>
              <Form.Item noStyle shouldUpdate={(prev, cur) => prev.is_glowing !== cur.is_glowing || prev.glow_color !== cur.glow_color || prev.badge_text !== cur.badge_text}>
                {({ getFieldValue }) => {
                  const glowOn = !!getFieldValue("is_glowing");
                  const gc = getFieldValue("glow_color") || "#e11d48";
                  const bt = String(getFieldValue("badge_text") || "").trim();
                  if (!glowOn && !bt) return null;
                  return (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 14px",
                        borderRadius: 6,
                        border: glowOn ? `1.5px solid ${gc}` : "1px solid var(--border-glass)",
                        boxShadow: glowOn ? `0 0 18px ${gc}55` : undefined,
                        background: "rgba(0,0,0,0.25)",
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Preview:</span>
                      {bt && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "3px 9px",
                            borderRadius: 3,
                            background: "#111116",
                            borderLeft: `2.5px solid ${gc}`,
                            color: "#fff",
                            fontSize: 10,
                            fontWeight: 800,
                            letterSpacing: 0.9,
                            textTransform: "uppercase",
                          }}
                        >
                          <span style={{ width: 5, height: 5, borderRadius: "50%", background: gc, boxShadow: `0 0 6px ${gc}` }} />
                          {bt}
                        </span>
                      )}
                      {glowOn && <span style={{ fontSize: 11, color: gc, fontWeight: 700 }}>Aura Frame Glow Active</span>}
                    </div>
                  );
                }}
              </Form.Item>
              </>
            ) },

          /* Tab B: Media Uploads */
          { label: "Media Gallery", key: "media", forceRender: true, children: (
              <>
              <DndContext sensors={[sensor]} onDragEnd={onDragEnd}>
                <SortableContext items={fileList.map((i) => i.uid)} strategy={horizontalListSortingStrategy}>
                  <Upload
                    multiple={true}
                    listType="picture-card"
                    fileList={fileList}
                    beforeUpload={() => false}
                    onChange={({ fileList: newFileList }) => setFileList(newFileList)}
                    onRemove={(file) => {
                      const rawId = file.response?.id || (!isNaN(Number(file.uid)) ? Number(file.uid) : null);
                      if (rawId && typeof rawId === 'number') {
                        setDeletedImageIds(prev => prev.includes(rawId) ? prev : [...prev, rawId]);
                      }
                      const currentFilenames = productForm.getFieldValue("image_filenames") || "";
                      const fileBaseName = file.url ? file.url.split('/').pop() : file.name;
                      if (fileBaseName && currentFilenames.includes(fileBaseName)) {
                        const updated = currentFilenames
                          .split(',')
                          .map((s: string) => s.trim())
                          .filter((s: string) => s && s !== fileBaseName)
                          .join(', ');
                        productForm.setFieldsValue({ image_filenames: updated });
                      }
                      return true;
                    }}
                    itemRender={(originNode, file) => (
                      <DraggableUploadListItem originNode={originNode} file={file} />
                    )}
                  >
                    <div><PlusOutlined /><div style={{ marginTop: 8 }}>Upload</div></div>
                  </Upload>
                </SortableContext>
              </DndContext>
              {fileList.length > 0 && (
                <div style={{ marginTop: 16, marginBottom: 24 }}>
                  <p>Select Main Image:</p>
                  <Space wrap>
                    {fileList.map((file) => (
                      <Button 
                        key={file.uid} 
                        type={mainImageUid === file.uid ? "primary" : "default"}
                        onClick={() => {
                          setMainImageUid(file.uid);
                          setFileList((prev) => {
                            const activeIndex = prev.findIndex((i) => i.uid === file.uid);
                            return arrayMove(prev, activeIndex, 0);
                          });
                        }}
                      >
                        {file.name || 'Image'}
                      </Button>
                    ))}
                  </Space>
                </div>
              )}

              <Form.Item 
                name="image_filenames" 
                label="Associated Media Library Image Filenames"
                help="Type or paste filenames of images already uploaded in the central Media Library (separated by commas, e.g. hoodie-front.webp, hoodie-back.webp). This will automatically link them to the product gallery."
              >
                <Input.TextArea placeholder="e.g. 1781024294094.webp, 17810242940s94.webp" rows={2} style={{ borderRadius: 0 }} />
              </Form.Item>

              <Divider>Video Media (Multiple Video URLs)</Divider>
              <div style={{ marginBottom: 8, fontSize: 12, color: "var(--text-muted)" }}>
                Add one or more YouTube links (watch, Shorts, youtu.be, embed) or direct MP4/WebM URLs. Videos are displayed in a 3-column row on the product page.
              </div>
              <Form.List name="video_urls">
                {(fields, { add, remove }) => (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                    {fields.map(({ key, name, ...restField }, index) => (
                      <div key={key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ minWidth: 68, fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
                          Video #{index + 1}
                        </span>
                        <Form.Item
                          {...restField}
                          name={name}
                          style={{ flex: 1, marginBottom: 0 }}
                        >
                          <Input
                            placeholder="https://www.youtube.com/watch?v=... or .mp4 URL"
                            style={{ borderRadius: 0 }}
                          />
                        </Form.Item>
                        <Button
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                          onClick={() => remove(name)}
                          aria-label={`Remove video ${index + 1}`}
                        />
                      </div>
                    ))}
                    <Button
                      type="dashed"
                      icon={<PlusOutlined />}
                      onClick={() => add("")}
                      block
                      style={{ borderRadius: 0 }}
                    >
                      Add Video URL
                    </Button>
                  </div>
                )}
              </Form.List>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="video_autoplay" label="Autoplay Video" valuePropName="checked">
                    <Switch />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="video_mute" label="Mute Video on Load" valuePropName="checked">
                    <Switch />
                  </Form.Item>
                </Col>
              </Row>
              </>
            ) },

          /* Tab C: Categorization */
          { label: "Categorization & Tags", key: "categorization", forceRender: true, children: (
              <>
              <Form.Item name="category_ids" label="Linked Drop Categories (Multi-select)" rules={[{ required: true, message: "Select at least one category!" }]}>
                <Select mode="multiple" placeholder="Select multiple collections mapping">
                  {flatCategories.map((c: any) => <Select.Option key={c.id} value={c.id}>{c.name}</Select.Option>)}
                </Select>
              </Form.Item>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="brand_id" label="Linked Brand">
                    <Select placeholder="Select brand label" allowClear>
                      {brands.map((b: any) => <Select.Option key={b.id} value={b.id}>{b.name}</Select.Option>)}
                    </Select>
                  </Form.Item>
                </Col>
              </Row>
              </>
            ) },

          /* Tab C: Pricing & Variants Builder */
          { label: "Pricing & Variants", key: "pricing", forceRender: true, children: (
              productType === "simple" ? (
                <div>
                  <Row gutter={16}>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="base_price"
                        label="Base Retail Price (৳)"
                        rules={[{ required: true, message: "Please input base retail price!" }]}
                      >
                        <InputNumber
                          style={{ width: "100%", borderRadius: 0 }}
                          min={0}
                          precision={2}
                          placeholder="e.g. 199.00"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="purchase_price"
                        label="Purchase / Costing Price (৳)"
                        tooltip="Cost of acquiring or manufacturing this item for profit & report tracking"
                      >
                        <InputNumber
                          style={{ width: "100%", borderRadius: 0 }}
                          min={0}
                          precision={2}
                          placeholder="e.g. 120.00 (Optional)"
                        />
                      </Form.Item>
                    </Col>
                  </Row>

                  {/* Dynamic Margin Preview */}
                  <Form.Item noStyle shouldUpdate={(prev, curr) => prev.base_price !== curr.base_price || prev.purchase_price !== curr.purchase_price}>
                    {({ getFieldValue }) => {
                      const retail = Number(getFieldValue("base_price")) || 0;
                      const cost = Number(getFieldValue("purchase_price")) || 0;
                      if (retail > 0 && cost > 0) {
                        const margin = retail - cost;
                        const marginPercent = ((margin / retail) * 100).toFixed(1);
                        return (
                          <div style={{
                            padding: "10px 14px",
                            marginBottom: 16,
                            borderRadius: 4,
                            background: margin >= 0 ? "rgba(16, 185, 129, 0.1)" : "rgba(239, 68, 68, 0.1)",
                            border: `1px solid ${margin >= 0 ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            fontSize: 13
                          }}>
                            <span>
                              Estimated Gross Profit per Unit:{" "}
                              <strong style={{ color: margin >= 0 ? "#10b981" : "#ef4444" }}>
                                ৳{margin.toFixed(2)} ({marginPercent}%)
                              </strong>
                            </span>
                            <Tag color={margin >= 0 ? "green" : "red"}>
                              {margin >= 0 ? "PROFITABLE" : "LOSS"}
                            </Tag>
                          </div>
                        );
                      }
                      return null;
                    }}
                  </Form.Item>

                  <Alert
                    message="Simple products use a single base pricing & costing value mapped to the default variant SKU for profit reporting."
                    type="info"
                    showIcon
                  />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <Row gutter={[12, 12]} align="bottom">
                    {attributes.map((attr: any) => (
                      <Col xs={24} sm={12} md={8} key={attr.code}>
                        <Form.Item label={`Option ${attr.name} (Select or Type)`}>
                          <Select
                            mode="tags"
                            placeholder={`e.g. Select ${attr.name}`}
                            onChange={(val) => {
                              const sortedVal = [...val].sort((a, b) => {
                                const idxA = attr.choices?.indexOf(a) ?? -1;
                                const idxB = attr.choices?.indexOf(b) ?? -1;
                                if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                                if (idxA !== -1) return -1;
                                if (idxB !== -1) return 1;
                                return String(a).localeCompare(String(b));
                              });
                              setVariantBuilderOptions({ ...variantBuilderOptions, [attr.code]: sortedVal });
                            }}
                            value={variantBuilderOptions[attr.code] || []}
                          >
                            {attr.choices?.map((c: string) => (
                              <Select.Option key={c} value={c}>{c}</Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                    ))}
                    <Col span={24} style={{ marginTop: 16 }}>
                      <Button type="primary" block onClick={handleBulkGenerateVariants} style={{ height: 38, borderRadius: 0 }}>
                        Auto-Generate Combinations
                      </Button>
                    </Col>
                  </Row>

                  {/* ── Apply to All Bulk Price Row ── */}
                  {variantsList.length > 0 && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 12px',
                      background: 'rgba(139,92,246,0.08)',
                      border: '1px solid rgba(139,92,246,0.25)',
                      borderRadius: 6,
                      marginBottom: 10
                    }}>
                      <span style={{ fontSize: 12, color: '#a78bfa', fontWeight: 600, whiteSpace: 'nowrap' }}>
                        Apply to All:
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: '#9ca3af', whiteSpace: 'nowrap' }}>Purchase Cost (৳)</span>
                        <InputNumber
                          placeholder="e.g. 350"
                          min={0}
                          value={bulkPurchasePrice}
                          onChange={(val) => setBulkPurchasePrice(val)}
                          style={{ width: 120, borderRadius: 4 }}
                        />
                        <Button
                          size="small"
                          type="primary"
                          style={{ borderRadius: 4, background: '#7c3aed', borderColor: '#7c3aed' }}
                          disabled={bulkPurchasePrice === null}
                          onClick={() => {
                            setVariantsList(variantsList.map(v => ({ ...v, purchase_price: bulkPurchasePrice })));
                          }}
                        >
                          Apply
                        </Button>
                      </div>
                      <div style={{ width: 1, height: 24, background: 'rgba(139,92,246,0.3)' }} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: '#9ca3af', whiteSpace: 'nowrap' }}>Selling Price (৳)</span>
                        <InputNumber
                          placeholder="e.g. 650"
                          min={0}
                          value={bulkSellingPrice}
                          onChange={(val) => setBulkSellingPrice(val)}
                          style={{ width: 120, borderRadius: 4 }}
                        />
                        <Button
                          size="small"
                          type="primary"
                          style={{ borderRadius: 4, background: '#7c3aed', borderColor: '#7c3aed' }}
                          disabled={bulkSellingPrice === null}
                          onClick={() => {
                            setVariantsList(variantsList.map(v => ({ ...v, selling_price: bulkSellingPrice })));
                          }}
                        >
                          Apply
                        </Button>
                      </div>
                    </div>
                  )}

                  <Table scroll={{ x: 'max-content' }}
                    size="small"
                    dataSource={variantsList}
                    rowKey={(record) => record.sku}
                    pagination={false}
                    columns={[
                      {
                        title: "Variant Image",
                        key: "image",
                        width: 140,
                        render: (record, r, idx) => (
                        <Select 
                            allowClear 
                            placeholder="Select Image" 
                            style={{ width: '100%' }}
                            value={record.image_id}
                            optionLabelProp="label"
                            dropdownStyle={{ padding: 4 }}
                            onChange={(val) => {
                              const updated = [...variantsList];
                              updated[idx].image_id = val;
                              setVariantsList(updated);
                            }}
                          >
                            {fileList.map((f: any) => {
                              const previewSrc = f.thumbUrl || f.url || (f.originFileObj ? URL.createObjectURL(f.originFileObj) : null);
                              return (
                                <Select.Option
                                  key={f.uid}
                                  value={f.response?.id || f.uid}
                                  label={
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      {previewSrc && (
                                        <img src={previewSrc} alt="" style={{ width: 20, height: 20, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }} />
                                      )}
                                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>{f.name}</span>
                                    </span>
                                  }
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                                    {previewSrc ? (
                                      <img src={previewSrc} alt={f.name} style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 4, flexShrink: 0, border: '1px solid #333' }} />
                                    ) : (
                                      <div style={{ width: 36, height: 36, background: '#222', borderRadius: 4, flexShrink: 0 }} />
                                    )}
                                    <span style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                                  </div>
                                </Select.Option>
                              );
                            })}
                          </Select>

                        )
                      },
                      {
                        title: "Attributes Combo",
                        key: "combo",
                        render: (record) => (
                          <Space>
                            {Object.entries(record.attributes)
                              .sort(([a], [b]) => {
                                const attrA = attributes.find(attr => attr.code === a);
                                const attrB = attributes.find(attr => attr.code === b);
                                const wA = attrA?.listing_order ?? 999;
                                const wB = attrB?.listing_order ?? 999;
                                if (wA !== wB) return wA - wB;
                                return a.localeCompare(b);
                              })
                              .map(([k, v]) => (
                                <Tag key={k} color="blue">{k.toUpperCase()}: {String(v)}</Tag>
                              ))}
                          </Space>
                        )
                      },
                      {
                        title: "Variant SKU",
                        key: "sku",
                        render: (record, r, idx) => (
                          <Input
                            value={record.sku}
                            onChange={(e) => {
                              const updated = [...variantsList];
                              updated[idx].sku = e.target.value;
                              setVariantsList(updated);
                            }}
                            style={{ borderRadius: 0 }}
                          />
                        )
                      },
                      {
                        title: "Purchase Cost (৳)",
                        key: "purchase",
                        width: 140,
                        render: (record, r, idx) => (
                          <InputNumber
                            value={record.purchase_price}
                            onChange={(val) => {
                              const updated = [...variantsList];
                              updated[idx].purchase_price = val;
                              setVariantsList(updated);
                            }}
                            style={{ width: "100%", borderRadius: 0 }}
                          />
                        )
                      },
                      {
                        title: "Selling Price (৳)",
                        key: "selling",
                        width: 140,
                        render: (record, r, idx) => (
                          <InputNumber
                            value={record.selling_price}
                            onChange={(val) => {
                              const updated = [...variantsList];
                              updated[idx].selling_price = val;
                              setVariantsList(updated);
                            }}
                            style={{ width: "100%", borderRadius: 0 }}
                          />
                        )
                      },
                      {
                        title: "Profit Margin (৳)",
                        key: "margin",
                        width: 120,
                        render: (record) => {
                          const margin = (record.selling_price || 0) - (record.purchase_price || 0);
                          return <span style={{ fontWeight: 600, color: margin >= 0 ? "green" : "red" }}>৳{margin.toFixed(2)}</span>;
                        }
                      },
                      {
                        title: "Active",
                        key: "active",
                        width: 80,
                        render: (record, r, idx) => (
                          <Switch
                            checked={record.is_active}
                            onChange={(val) => {
                              const updated = [...variantsList];
                              updated[idx].is_active = val;
                              setVariantsList(updated);
                            }}
                          />
                        )
                      },
                      {
                        title: "Action",
                        key: "action",
                        width: 60,
                        render: (record, r, idx) => (
                          <Popconfirm title="Delete this variant?" onConfirm={() => {
                              const updated = [...variantsList];
                              updated.splice(idx, 1);
                              setVariantsList(updated);
                            }}>
                            <Button danger type="text" icon={<DeleteOutlined />} />
                          </Popconfirm>
                        )
                      }
                    ]}
                  />
                </div>
              )
            ) },

          /* Tab E: Reusable Templates Content Blocks */
          { label: "Content Templates", key: "templates", forceRender: true, children: (
              <>
              <Form.Item name="size_guide_template_id" label="Size Guide Template Block">
                <Select placeholder="Attach reusable size chart guide template" allowClear>
                  {sizeTemplates.map((t: any) => <Select.Option key={t.id} value={t.id}>{t.name}</Select.Option>)}
                </Select>
              </Form.Item>
              <Form.Item name="care_instructions_template_id" label="Wash & Care Template Block">
                <Select placeholder="Attach reusable wash instructions template" allowClear>
                  {careTemplates.map((t: any) => <Select.Option key={t.id} value={t.id}>{t.name}</Select.Option>)}
                </Select>
              </Form.Item>
              <Alert message="Editing these attached templates from settings will automatically refresh layouts across all catalog items." type="warning" showIcon />
              </>
            ) }
        ]} />
        </Form>
      </Modal>

      {/* Attribute definition modal */}
      <Modal
        title="Define Global Attribute Schema"
        open={isAttributeModalOpen}
        onCancel={() => setIsAttributeModalOpen(false)}
        onOk={() => attributeForm.submit()}
      >
        <Form form={attributeForm} onFinish={handleAttributeSubmit} layout="vertical">
          <Form.Item name="name" label="Attribute Label" rules={[{ required: true, message: "Please input attribute label!" }]}>
            <Input placeholder="e.g. Fabric Blend" style={{ borderRadius: 0 }} />
          </Form.Item>
          <Form.Item name="code" label="Unique Code Identifier" rules={[{ required: true, message: "Please input code!" }]}>
            <Input placeholder="e.g. fabric_blend" style={{ borderRadius: 0 }} />
          </Form.Item>
          <Form.Item name="type" label="Attribute Type" rules={[{ required: true }]}>
            <Select placeholder="Select data entry type">
              <Select.Option value="text">Text Field</Select.Option>
              <Select.Option value="number">Numeric Field</Select.Option>
              <Select.Option value="boolean">Checkbox Boolean</Select.Option>
              <Select.Option value="select">Dropdown List (Choices)</Select.Option>
            </Select>
          </Form.Item>
          
          <Form.Item noStyle shouldUpdate={(prevValues, currentValues) => prevValues.type !== currentValues.type}>
            {({ getFieldValue }) => {
              const type = getFieldValue('type');
              if (type !== 'select') return null;
              
              return (
                <Form.Item name="display_style" label="Display Style" rules={[{ required: true }]} initialValue="text">
                  <Select placeholder="Select display style on storefront">
                    <Select.Option value="text">Text Button</Select.Option>
                    <Select.Option value="color">Color Swatch</Select.Option>
                    <Select.Option value="image">Image Swatch</Select.Option>
                  </Select>
                </Form.Item>
              );
            }}
          </Form.Item>

          <Form.Item noStyle shouldUpdate={(prevValues, currentValues) => prevValues.type !== currentValues.type || prevValues.display_style !== currentValues.display_style}>
            {({ getFieldValue }) => {
              const type = getFieldValue('type');
              const display_style = getFieldValue('display_style') || 'text';
              if (type !== 'select') return null;

              if (display_style === 'color' || display_style === 'image') {
                return (
                  <div style={{ marginBottom: 24 }}>
                    <div style={{ marginBottom: 8 }}>Dynamic Swatches (Text and {display_style === 'color' ? 'Hex Code' : 'Image URL'})</div>
                    <Form.List name="choices_list">
                      {(fields, { add, remove }) => (
                        <>
                          {fields.map(({ key, name, ...restField }) => (
                            <Space key={key} style={{ display: 'flex', marginBottom: 8 }} align="baseline">
                              <Form.Item
                                {...restField}
                                name={[name, 'value']}
                                rules={[{ required: true, message: 'Missing choice text' }]}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder="Choice (e.g. Red)" />
                              </Form.Item>
                              <Form.Item
                                {...restField}
                                name={[name, 'meta']}
                                rules={[{ required: true, message: `Missing ${display_style === 'color' ? 'Hex' : 'URL'}` }]}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder={display_style === 'color' ? "#FF0000" : "https://..."} />
                              </Form.Item>
                              <MinusCircleOutlined onClick={() => remove(name)} style={{ color: 'red' }} />
                            </Space>
                          ))}
                          <Form.Item style={{ marginTop: 8, marginBottom: 0 }}>
                            <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />}>
                              Add Swatch Choice
                            </Button>
                          </Form.Item>
                        </>
                      )}
                    </Form.List>
                  </div>
                );
              }

              return (
                <Form.Item name="choices" label="Dropdown Choices (Comma separated list)">
                  <Input placeholder="e.g. 100% Cotton, 80/20 Cotton Poly" style={{ borderRadius: 0 }} />
                </Form.Item>
              );
            }}
          </Form.Item>
          <Form.Item name="listing_order" label="Listing Order" initialValue={0}>
            <InputNumber style={{ width: '100%', borderRadius: 0 }} />
          </Form.Item>
        </Form>
      </Modal>
      {/* CRUD Modals */}
      <Modal title="Category" open={isCategoryModalOpen} onCancel={() => setIsCategoryModalOpen(false)} onOk={() => categoryForm.submit()}>
        <Form form={categoryForm} onFinish={handleCategorySubmit} layout="vertical">
          <Form.Item name="name" label="Category Name" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="slug" label="Slug"><Input /></Form.Item>
          <Form.Item name="is_active" label="Status" valuePropName="checked" initialValue={true}><Switch checkedChildren="Active" unCheckedChildren="Inactive" /></Form.Item>
          <Form.Item name="listing_order" label="Listing Order" initialValue={0}><InputNumber style={{width: '100%'}} /></Form.Item>
          <Form.Item name="parent_id" label="Parent Category">
            <Select allowClear>
              {categories.map((c: any) => <Select.Option key={c.id} value={c.id}>{c.name}</Select.Option>)}
            </Select>
          </Form.Item>

          <Divider>Highlight & Glow Effect</Divider>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
            Parent categories render an <b>Editorial Halo</b> orbiting rim glow; subcategories automatically render a distinct <b>Prism Shimmer</b> glass sweep so both look cohesive together.
          </div>
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="is_highlighted" label="Enable Glow Highlight" valuePropName="checked" initialValue={false}>
                <Switch checkedChildren="ON" unCheckedChildren="OFF" />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item name="highlight_label" label="Micro Label (optional)" initialValue="">
                <Input maxLength={16} placeholder="e.g. HOT, NEW, DROP, SALE" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="highlight_color" label="Glow Accent Color" initialValue="#e11d48">
            <Input placeholder="#e11d48" />
          </Form.Item>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: -12, marginBottom: 16 }}>
            {["#e11d48", "#7c3aed", "#0891b2", "#d97706", "#059669", "#db2777", "#b45309"].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => categoryForm.setFieldsValue({ highlight_color: hex })}
                aria-label={`Select color ${hex}`}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  background: hex,
                  border: "2px solid rgba(255,255,255,0.4)",
                  cursor: "pointer",
                  boxShadow: `0 0 8px ${hex}88`,
                }}
              />
            ))}
          </div>

          <Form.Item label="Category Image (Megamenu Preview)">
            <input 
              type="file" 
              accept="image/*" 
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setCategoryImage(e.target.files[0]);
                }
              }} 
            />
            {editingCategory?.image && !categoryImage && (
              <div style={{ marginTop: 10 }}>
                <img src={editingCategory.image} alt="current" style={{ width: 80, height: 80, objectFit: 'cover' }} />
              </div>
            )}
          </Form.Item>
        </Form>
      </Modal>

      <Modal title="Brand" open={isBrandModalOpen} onCancel={() => setIsBrandModalOpen(false)} onOk={() => brandForm.submit()}>
        <Form form={brandForm} onFinish={handleBrandSubmit} layout="vertical">
          <Form.Item name="name" label="Brand Name" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="slug" label="Slug"><Input /></Form.Item>
          <Form.Item name="listing_order" label="Listing Order" initialValue={0}><InputNumber style={{ width: '100%' }} /></Form.Item>
        </Form>
      </Modal>

      <Modal title="Size Guide Template" open={isSizeModalOpen} onCancel={() => setIsSizeModalOpen(false)} onOk={() => sizeForm.submit()}>
        <Form form={sizeForm} onFinish={handleSizeSubmit} layout="vertical">
          <Form.Item name="name" label="Template Name" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.List name="tables" initialValue={[{ name: "Size Guide", headers: "", rows: "" }]}>
            {(fields, { add, remove }) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {fields.map(({ key, name, ...restField }) => (
                  <div key={key} style={{ border: '1px solid #eee', padding: 16, borderRadius: 8, position: 'relative', background: '#fafafa' }}>
                    {fields.length > 1 && (
                      <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} style={{ position: 'absolute', top: 8, right: 8 }} />
                    )}
                    <Form.Item {...restField} name={[name, 'name']} label="Table Name (e.g. Tees Size)" rules={[{ required: true }]}><Input /></Form.Item>
                    <Form.Item {...restField} name={[name, 'headers']} label="Columns (comma separated)" rules={[{ required: true }]}><Input placeholder="Size,Chest,Length" /></Form.Item>
                    <Form.Item {...restField} name={[name, 'rows']} label="Rows (CSV format, one per line)" rules={[{ required: true }]}><Input.TextArea rows={4} placeholder={"S,38,28\nM,40,29"} /></Form.Item>
                  </div>
                ))}
                <Button type="dashed" onClick={() => add({ name: "", headers: "", rows: "" })} block icon={<PlusOutlined />}>
                  Add Another Size Guide Table
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal title="Wash & Care Template" open={isCareModalOpen} onCancel={() => setIsCareModalOpen(false)} onOk={() => careForm.submit()}>
        <Form form={careForm} onFinish={handleCareSubmit} layout="vertical">
          <Form.Item name="name" label="Template Name" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="instructions" label="Care Instructions HTML/Rich Text" rules={[{ required: true }]}><Input.TextArea rows={6} /></Form.Item>
        </Form>
      </Modal>

    </Space>
  );
};

export default Catalog;




