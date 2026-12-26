<template>
  <div class="page-container">
    <el-card>
      <template #header>
        <span>历史订单导入</span>
      </template>

      <!-- 导入说明 -->
      <el-alert
        title="仅导入历史业绩，按已有规则计奖。不会生成商城订单或实际收款。"
        type="info"
        :closable="false"
        style="margin-bottom: 20px"
      >
        <template #default>
          <p>必填项为订单编号、订单金额、下单时间、订单归属登录账号、商品数量。商品名称和备注可留空。</p>
          <p>下单时间请按 2025-05-06 08:00:00 填写，金额最多两位小数，数量为正整数。</p>
          <p>相同历史单号、内容一致将跳过。内容冲突或旧记录无法确认时，请先核对。只需修正失败行后重传。</p>
        </template>
      </el-alert>

      <!-- 下载模板 -->
      <div class="template-section">
        <el-button type="primary" @click="downloadTemplate">
          <el-icon><Download /></el-icon>
          下载导入模板
        </el-button>
      </div>

      <!-- 上传文件 -->
      <el-upload
        ref="uploadRef"
        class="upload-section"
        drag
        :auto-upload="false"
        :limit="1"
        :on-exceed="handleExceed"
        :on-change="handleChange"
        :on-remove="clearSelection"
        :disabled="loading"
        accept=".xlsx,.xls,.csv"
      >
        <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
        <div class="el-upload__text">
          将文件拖到此处，或<em>点击上传</em>
        </div>
        <template #tip>
          <div class="el-upload__tip">
            支持 .xlsx、.xls、UTF-8 编码的 .csv，最多 5MB、5000 行。
          </div>
        </template>
      </el-upload>

      <!-- 操作按钮 -->
      <div class="action-section">
        <el-button type="primary" @click="handleImport" :loading="loading" :disabled="!file">
          <el-icon><Upload /></el-icon>
          开始导入
        </el-button>
      </div>

      <div v-if="loading || importResult" class="progress-panel">
        <div class="progress-header">
          <span>{{ loading ? '正在逐条导入' : '导入进度' }}</span>
          <span>{{ processedCount }} / {{ importResult?.totalCount || 0 }} 条</span>
        </div>
        <el-progress :percentage="progressPercentage" :status="progressStatus" :stroke-width="18" text-inside />
        <div v-if="loading" class="progress-tip">页面会自动刷新成功、跳过、失败和总进度，请勿重复提交。</div>
      </div>

      <!-- 导入结果 -->
      <div v-if="importResult" class="result-section">
        <el-divider />
        <h3>导入结果</h3>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="批次编号">{{ importResult.batchNo }}</el-descriptions-item>
          <el-descriptions-item label="总记录数">{{ importResult.totalCount }}</el-descriptions-item>
          <el-descriptions-item label="成功数">
            <span style="color: #67c23a">{{ importResult.successCount }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="重复跳过">{{ importResult.skippedCount || 0 }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ importResult.statusName }}</el-descriptions-item>
          <el-descriptions-item label="失败数">
            <span style="color: #f56c6c">{{ importResult.failCount }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 错误信息 -->
        <div v-if="importResult.errorMessages?.length" class="error-section">
          <h4>错误信息</h4>
          <el-scrollbar max-height="200px">
            <p v-for="(msg, index) in importResult.errorMessages" :key="index" class="error-msg">
              {{ msg }}
            </p>
          </el-scrollbar>
        </div>

        <el-button type="primary" style="margin-top: 15px" @click="viewResult">
          查看详情
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, UploadFilled, Upload } from '@element-plus/icons-vue'
import { getImportResult, importOrdersByFile } from '@/api/import'

const router = useRouter()
const uploadRef = ref(null)
const loading = ref(false)
const file = ref(null)
const importResult = ref(null)
let progressTimer = null
let activeBatch = null

const processedCount = computed(() => importResult.value?.processedCount
  ?? ((importResult.value?.successCount || 0) + (importResult.value?.failCount || 0)))
const progressPercentage = computed(() => importResult.value?.progressPercent
  ?? (importResult.value?.totalCount ? Math.round(processedCount.value * 100 / importResult.value.totalCount) : 0))
const progressStatus = computed(() => !loading.value && (importResult.value?.failCount || 0) > 0 ? 'warning' : undefined)

const stopPolling = () => {
  if (progressTimer) window.clearInterval(progressTimer)
  progressTimer = null
  activeBatch = null
}

const pollProgress = async (batchNo) => {
  try {
    const res = await getImportResult(batchNo, true)
    if (res.data && activeBatch === batchNo) importResult.value = res.data
  } catch {
    // 文件仍在解析、批次尚未创建时保持安静，下一轮继续查询。
  }
}

const startPolling = (batchNo) => {
  stopPolling()
  activeBatch = batchNo
  pollProgress(batchNo)
  progressTimer = window.setInterval(() => pollProgress(batchNo), 800)
}

// 下载模板
const downloadTemplate = () => {
  downloadCsv('订单导入模板.csv', '订单编号,订单金额,下单时间,订单归属登录账号,商品名称,商品数量,备注\n')
}

// 文件变化
const clearSelection = () => {
  file.value = null
  importResult.value = null
}
const handleChange = (uploadFile) => {
  clearSelection()
  if (uploadFile.raw.size > 5 * 1024 * 1024) {
    uploadRef.value?.clearFiles()
    return ElMessage.warning('文件不能超过 5MB')
  }
  file.value = uploadFile.raw
}

// 超出限制
const handleExceed = () => {
  ElMessage.warning('只能上传一个文件')
}

// 开始导入
const handleImport = async () => {
  if (loading.value) return
  if (!file.value) {
    ElMessage.warning('请先选择文件')
    return
  }

  loading.value = true
  importResult.value = null
  const batchNo = `BATCHWEB${Date.now()}${Math.random().toString(36).slice(2, 8)}`.toUpperCase()
  startPolling(batchNo)
  try {
    const res = await importOrdersByFile(file.value, 1, 'admin', batchNo)
    importResult.value = res.data
    const { successCount, failCount, skippedCount = 0 } = res.data
    const summary = `成功 ${successCount} 条，重复跳过 ${skippedCount} 条，失败 ${failCount} 条`
    if (failCount && !successCount) ElMessage.error(summary)
    else if (failCount) ElMessage.warning(summary)
    else if (!successCount) ElMessage.info(summary)
    else ElMessage.success(summary)
    file.value = null
    uploadRef.value?.clearFiles()
  } catch {
    await pollProgress(batchNo)
    ElMessage.warning(`请核对批次 ${batchNo} 的结果后再操作`)
  } finally {
    stopPolling()
    loading.value = false
  }
}

onBeforeUnmount(stopPolling)

// 查看详情
const viewResult = () => {
  if (importResult.value) {
    router.push(`/import/result/${importResult.value.batchNo}`)
  }
}

const downloadCsv = (filename, content) => {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}
</script>

<style lang="scss" scoped>
.template-section {
  margin-bottom: 20px;
}

.upload-section {
  margin-bottom: 20px;
}

.action-section {
  margin-bottom: 20px;
}

.progress-panel {
  margin: 18px 0;
  padding: 16px 18px;
  border: 1px solid #d9ecff;
  border-radius: 10px;
  background: #f5faff;
}

.progress-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: 10px;
  color: #303133;
  font-weight: 600;
}

.progress-tip {
  margin-top: 9px;
  color: #909399;
  font-size: 13px;
}

.result-section {
  .error-section {
    margin-top: 15px;

    h4 {
      color: #f56c6c;
      margin-bottom: 10px;
    }

    .error-msg {
      color: #f56c6c;
      font-size: 14px;
      margin: 5px 0;
    }
  }
}
</style>
