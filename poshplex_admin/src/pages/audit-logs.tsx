import React, { useState, useEffect, useCallback } from "react";
import {
  Card,
  Table,
  Tag,
  Input,
  Select,
  DatePicker,
  Button,
  Space,
  Typography,
  Drawer,
  Descriptions,
  Row,
  Col,
  Statistic,
  Dropdown,
  message,
  Tooltip,
  Empty,
} from "antd";
import type { MenuProps, TablePaginationConfig } from "antd";
import {
  DeleteOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  EyeOutlined,
  CopyOutlined,
  UserOutlined,
  DatabaseOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import axios from "axios";
import { useGetIdentity } from "@refinedev/core";
import dayjs, { Dayjs } from "dayjs";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const API_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.VITE_SERVER_URL ||
    (window.location.hostname === "admin.poshplexbd.com"
      ? "https://poshplexbd.com"
      : "http://localhost:8000")) + "/api/v1";

interface AuditUser {
  id: number;
  username: string;
  email: string;
  role: string;
}

interface AuditLogEntry {
  id: number;
  user: AuditUser | null;
  action: "CREATE" | "UPDATE" | "DELETE";
  model_name: string;
  model_id: string;
  old_values: Record<string, any>;
  new_values: Record<string, any>;
  timestamp: string;
}

interface AuditStats {
  total_deletes: number;
  deletes_today: number;
  unique_users: number;
  unique_models: number;
}

const ACTION_COLORS: Record<string, string> = {
  DELETE: "error",
  UPDATE: "warning",
  CREATE: "success",
};

const extractMeta = (entry: AuditLogEntry): Record<string, any> => {
  const raw = entry.old_values && typeof entry.old_values === "object" ? entry.old_values : {};
  return raw._meta && typeof raw._meta === "object" ? raw._meta : {};
};

const extractRecordFields = (entry: AuditLogEntry): Record<string, any> => {
  const raw = entry.old_values && typeof entry.old_values === "object" ? entry.old_values : {};
  const copy: Record<string, any> = {};
  Object.keys(raw).forEach((k) => {
    if (k !== "_meta") copy[k] = raw[k];
  });
  return copy;
};

const formatValue = (val: any): string => {
  if (val === null || val === undefined) return "—";
  if (typeof val === "object") {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
};

export const AuditLogsPage: React.FC = () => {
  const { data: identity } = useGetIdentity<any>();
  // Strictly gate file exports to Super Admin accounts (backend also enforces enforce_superuser)
  const isSuperUser = !!(identity?.permissions?.superuser || identity?.is_superuser);

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [stats, setStats] = useState<AuditStats>({
    total_deletes: 0,
    deletes_today: 0,
    unique_users: 0,
    unique_models: 0,
  });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);

  const [actionFilter, setActionFilter] = useState<string>("DELETE");
  const [modelFilter, setModelFilter] = useState<string | undefined>(undefined);
  const [searchInput, setSearchInput] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);

  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const getHeaders = () => {
    const token = localStorage.getItem("poshplex_access_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchModels = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/core/audit-logs/models`, {
        headers: getHeaders(),
      });
      if (Array.isArray(res.data)) {
        setModels(res.data);
      }
    } catch {
      // Ignore silent filter dropdown errors (table error handler surfaces 403/network issues)
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, any> = { page, limit };
      if (actionFilter && actionFilter !== "ALL") params.action = actionFilter;
      if (modelFilter) params.model_name = modelFilter;
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (dateRange && dateRange[0]) params.date_from = dateRange[0].format("YYYY-MM-DD");
      if (dateRange && dateRange[1]) params.date_to = dateRange[1].format("YYYY-MM-DD");

      const res = await axios.get(`${API_URL}/core/audit-logs/paginated`, {
        params,
        headers: getHeaders(),
      });
      setLogs(res.data?.items || []);
      setTotal(res.data?.total || 0);
      if (res.data?.stats) {
        setStats(res.data.stats);
      }
    } catch (err: any) {
      if (err?.response?.status === 403) {
        message.error("You do not have permission to view deletion & audit logs.");
      } else {
        message.error("Failed to load deletion & audit logs.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, limit, actionFilter, modelFilter, searchTerm, dateRange]);

  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleExport = async (format: "csv" | "json" | "log") => {
    if (!isSuperUser) return;
    setExporting(true);
    try {
      const params: Record<string, any> = { format };
      if (actionFilter && actionFilter !== "ALL") params.action = actionFilter;
      if (modelFilter) params.model_name = modelFilter;
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (dateRange && dateRange[0]) params.date_from = dateRange[0].format("YYYY-MM-DD");
      if (dateRange && dateRange[1]) params.date_to = dateRange[1].format("YYYY-MM-DD");

      const res = await axios.get(`${API_URL}/core/audit-logs/export`, {
        params,
        headers: getHeaders(),
        responseType: "blob",
      });

      const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      const ext = format === "log" ? "log" : format;
      link.href = blobUrl;
      link.setAttribute("download", `poshplex_deletion_logs_${dayjs().format("YYYYMMDD_HHmmss")}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      message.success(`Exported ${ext.toUpperCase()} log file.`);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        message.error("Only Super Admin accounts can export log files.");
      } else {
        message.error("Failed to export log file.");
      }
    } finally {
      setExporting(false);
    }
  };

  const exportMenuItems: MenuProps["items"] = [
    { key: "log", label: "Download .log file (JSON Lines)", onClick: () => handleExport("log") },
    { key: "csv", label: "Download .csv file", onClick: () => handleExport("csv") },
    { key: "json", label: "Download .json file", onClick: () => handleExport("json") },
  ];

  const handleTableChange = (pagination: TablePaginationConfig) => {
    setPage(pagination.current || 1);
    setLimit(pagination.pageSize || 25);
  };

  const handleCopyJson = (entry: AuditLogEntry) => {
    navigator.clipboard
      .writeText(JSON.stringify(entry, null, 2))
      .then(() => message.success("Log JSON copied to clipboard."))
      .catch(() => message.error("Could not copy to clipboard."));
  };

  const columns = [
    {
      title: "Timestamp",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 175,
      render: (ts: string) => (
        <div>
          <div style={{ fontWeight: 500, color: "var(--text-main)", fontSize: 13 }}>
            {dayjs(ts).format("DD MMM YYYY, hh:mm A")}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {dayjs(ts).format("HH:mm:ss")}
          </div>
        </div>
      ),
    },
    {
      title: "Action",
      dataIndex: "action",
      key: "action",
      width: 100,
      render: (action: string) => (
        <Tag color={ACTION_COLORS[action] || "default"} style={{ fontWeight: 600 }}>
          {action}
        </Tag>
      ),
    },
    {
      title: "Module / Record",
      key: "model",
      render: (_: any, record: AuditLogEntry) => {
        const meta = extractMeta(record);
        return (
          <div>
            <Space size={6}>
              <Tag color="purple">{record.model_name}</Tag>
              <Text style={{ color: "var(--text-muted)", fontSize: 12 }}>ID: {record.model_id}</Text>
            </Space>
            {meta.label && (
              <div style={{ fontSize: 12, color: "var(--text-main)", marginTop: 4 }}>
                {meta.label}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: "Deleted / Acted By",
      key: "user",
      width: 180,
      render: (_: any, record: AuditLogEntry) => {
        const meta = extractMeta(record);
        const username = record.user?.username || meta.deleted_by_username || "System";
        const role = record.user?.role || meta.deleted_by_role || "";
        return (
          <div>
            <div style={{ fontWeight: 500, color: "var(--text-main)" }}>
              <UserOutlined style={{ marginRight: 6, color: "var(--accent-cyan)" }} />
              {username}
            </div>
            {role && (
              <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "capitalize" }}>
                {role}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: "Source / Request",
      key: "request",
      width: 210,
      render: (_: any, record: AuditLogEntry) => {
        const meta = extractMeta(record);
        if (!meta.request_path && !meta.ip_address) {
          return <Text style={{ color: "var(--text-muted)", fontSize: 12 }}>—</Text>;
        }
        return (
          <div style={{ fontSize: 12 }}>
            {meta.request_path && (
              <Tooltip title={`${meta.request_method || ""} ${meta.request_path}`}>
                <div
                  style={{
                    color: "var(--text-main)",
                    maxWidth: 195,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    fontFamily: "monospace",
                  }}
                >
                  {meta.request_method ? `${meta.request_method} ` : ""}
                  {meta.request_path}
                </div>
              </Tooltip>
            )}
            {meta.ip_address && (
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>IP: {meta.ip_address}</div>
            )}
          </div>
        );
      },
    },
    {
      title: "Snapshot",
      key: "actions",
      width: 100,
      align: "center" as const,
      render: (_: any, record: AuditLogEntry) => (
        <Button
          type="text"
          icon={<EyeOutlined />}
          onClick={() => setSelectedLog(record)}
          style={{ color: "var(--accent-purple)" }}
        >
          View
        </Button>
      ),
    },
  ];

  const selectedMeta = selectedLog ? extractMeta(selectedLog) : {};
  const selectedFields = selectedLog ? extractRecordFields(selectedLog) : {};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0, color: "var(--text-main)" }}>
            <FileSearchOutlined style={{ marginRight: 10, color: "#f43f5e" }} />
            Deletion & Audit Logs
          </Title>
          <Text style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Immutable log of records deleted or modified across the Poshplex admin panel (backed by database + rotating <code>logs/deletions.log</code>).
          </Text>
        </div>

        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              fetchLogs();
              fetchModels();
            }}
            loading={loading}
          >
            Refresh
          </Button>
          {isSuperUser && (
            <Dropdown menu={{ items: exportMenuItems }} placement="bottomRight">
              <Button type="primary" icon={<DownloadOutlined />} loading={exporting}>
                Export Log File
              </Button>
            </Dropdown>
          )}
        </Space>
      </div>

      {/* KPI Cards */}
      <Row gutter={[12, 12]}>
        <Col xs={12} sm={6}>
          <Card className="glass-card" bodyStyle={{ padding: 16 }}>
            <Statistic
              title={<span style={{ color: "var(--text-muted)" }}>Total Deletions</span>}
              value={stats.total_deletes}
              prefix={<DeleteOutlined style={{ color: "#f43f5e" }} />}
              valueStyle={{ color: "var(--text-main)", fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="glass-card" bodyStyle={{ padding: 16 }}>
            <Statistic
              title={<span style={{ color: "var(--text-muted)" }}>Deleted Today</span>}
              value={stats.deletes_today}
              prefix={<ClockCircleOutlined style={{ color: "#f59e0b" }} />}
              valueStyle={{ color: "var(--text-main)", fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="glass-card" bodyStyle={{ padding: 16 }}>
            <Statistic
              title={<span style={{ color: "var(--text-muted)" }}>Staff Actors</span>}
              value={stats.unique_users}
              prefix={<UserOutlined style={{ color: "#38bdf8" }} />}
              valueStyle={{ color: "var(--text-main)", fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="glass-card" bodyStyle={{ padding: 16 }}>
            <Statistic
              title={<span style={{ color: "var(--text-muted)" }}>Modules Affected</span>}
              value={stats.unique_models}
              prefix={<DatabaseOutlined style={{ color: "#a78bfa" }} />}
              valueStyle={{ color: "var(--text-main)", fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      {/* Filters */}
      <Card className="glass-card" bodyStyle={{ padding: 16 }}>
        <Space wrap size={[12, 12]} style={{ width: "100%" }}>
          <Input.Search
            placeholder="Search ID, label, user, or record snapshot..."
            allowClear
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              if (!e.target.value) {
                setSearchTerm("");
                setPage(1);
              }
            }}
            onSearch={(val) => {
              setSearchTerm(val);
              setPage(1);
            }}
            style={{ width: 280, maxWidth: "100%" }}
          />
          <Select
            value={actionFilter}
            onChange={(val) => {
              setActionFilter(val);
              setPage(1);
            }}
            style={{ width: 150 }}
            options={[
              { value: "DELETE", label: "Deletions Only" },
              { value: "ALL", label: "All Actions" },
              { value: "UPDATE", label: "Updates" },
              { value: "CREATE", label: "Creates" },
            ]}
          />
          <Select
            allowClear
            placeholder="Filter by module"
            value={modelFilter}
            onChange={(val) => {
              setModelFilter(val);
              setPage(1);
            }}
            style={{ width: 200 }}
            showSearch
            options={models.map((m) => ({ value: m, label: m }))}
          />
          <RangePicker
            value={dateRange}
            onChange={(vals) => {
              setDateRange(vals as [Dayjs | null, Dayjs | null] | null);
              setPage(1);
            }}
          />
        </Space>
      </Card>

      {/* Logs Table */}
      <Card className="glass-card" bodyStyle={{ padding: 0 }}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={logs}
          loading={loading}
          scroll={{ x: 860 }}
          onChange={handleTableChange}
          pagination={{
            current: page,
            pageSize: limit,
            total,
            showSizeChanger: true,
            pageSizeOptions: ["25", "50", "100"],
            showTotal: (t) => `${t} log entries`,
          }}
          locale={{
            emptyText: (
              <Empty
                description={
                  <span style={{ color: "var(--text-muted)" }}>
                    No deletion or audit logs match your current filters.
                  </span>
                }
              />
            ),
          }}
        />
      </Card>

      {/* Snapshot Detail Drawer */}
      <Drawer
        title={
          selectedLog ? (
            <Space>
              <Tag color={ACTION_COLORS[selectedLog.action] || "default"}>
                {selectedLog.action}
              </Tag>
              <span>
                {selectedLog.model_name} #{selectedLog.model_id}
              </span>
            </Space>
          ) : (
            "Log Snapshot"
          )
        }
        open={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        width={620}
        extra={
          selectedLog && (
            <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopyJson(selectedLog)}>
              Copy JSON
            </Button>
          )
        }
      >
        {selectedLog && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <Descriptions
              title="Event Metadata"
              bordered
              size="small"
              column={1}
            >
              <Descriptions.Item label="Log ID">{selectedLog.id}</Descriptions.Item>
              <Descriptions.Item label="Timestamp">
                {dayjs(selectedLog.timestamp).format("DD MMM YYYY, HH:mm:ss")} ({selectedLog.timestamp})
              </Descriptions.Item>
              <Descriptions.Item label="Actor">
                {selectedLog.user?.username || selectedMeta.deleted_by_username || "System"}
                {(selectedLog.user?.role || selectedMeta.deleted_by_role) && (
                  <Tag style={{ marginLeft: 8 }}>{selectedLog.user?.role || selectedMeta.deleted_by_role}</Tag>
                )}
              </Descriptions.Item>
              {selectedMeta.label && (
                <Descriptions.Item label="Record Label">{selectedMeta.label}</Descriptions.Item>
              )}
              {selectedMeta.model_label && (
                <Descriptions.Item label="Django Model">{selectedMeta.model_label}</Descriptions.Item>
              )}
              {selectedMeta.request_path && (
                <Descriptions.Item label="Request">
                  <code>
                    {selectedMeta.request_method} {selectedMeta.request_path}
                  </code>
                </Descriptions.Item>
              )}
              {selectedMeta.ip_address && (
                <Descriptions.Item label="Client IP">{selectedMeta.ip_address}</Descriptions.Item>
              )}
              {selectedMeta.user_agent && (
                <Descriptions.Item label="User Agent">
                  <span style={{ fontSize: 12, wordBreak: "break-word" }}>{selectedMeta.user_agent}</span>
                </Descriptions.Item>
              )}
            </Descriptions>

            {Object.keys(selectedFields).length > 0 && (
              <Descriptions
                title="Deleted / Previous Record Snapshot"
                bordered
                size="small"
                column={1}
              >
                {Object.entries(selectedFields).map(([k, v]) => (
                  <Descriptions.Item key={k} label={k}>
                    <span style={{ wordBreak: "break-word", fontFamily: "monospace", fontSize: 12 }}>
                      {formatValue(v)}
                    </span>
                  </Descriptions.Item>
                ))}
              </Descriptions>
            )}

            <div>
              <Title level={5} style={{ marginBottom: 8 }}>
                Raw JSON Entry
              </Title>
              <pre
                style={{
                  background: "rgba(0,0,0,0.35)",
                  border: "1px solid var(--border-glass)",
                  borderRadius: 8,
                  padding: 12,
                  maxHeight: 300,
                  overflow: "auto",
                  fontSize: 11,
                  color: "#e2e8f0",
                  margin: 0,
                }}
              >
                {JSON.stringify(selectedLog, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};

export default AuditLogsPage;
