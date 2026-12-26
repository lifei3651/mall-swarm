<template>
  <div class="page-container">
    <!-- 搜索区域 -->
    <div class="search-container">
      <el-form :inline="true" :model="searchForm">
        <el-form-item label="会员查询">
          <el-input v-model="searchForm.memberKey" placeholder="登录账号/手机号/名称" clearable @keyup.enter="handleSearch" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">搜索</el-button>
          <el-button @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <el-alert v-if="queryError" :title="queryError" type="warning" :closable="false" show-icon class="search-feedback">
      <el-button link type="primary" @click="fetchData">重新查询</el-button>
    </el-alert>
    <el-alert v-if="searchFeedback" :title="searchFeedback" type="warning" :closable="false" show-icon class="search-feedback" />

    <!-- 表格 -->
    <el-table
      :data="tableData"
      v-loading="loading"
      :empty-text="tableEmptyText"
      style="width: 100%"
    >
      <el-table-column prop="memberAccount" label="登录账号" width="145" />
      <el-table-column prop="agentName" label="会员名称" width="120" />
      <el-table-column prop="totalCommission" label="累计佣金" width="120">
        <template #default="{ row }">
          <span style="color: #409eff">{{ row.unavailable ? '—' : '¥' + row.totalCommission }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="settledCommission" label="已结算" width="120">
        <template #default="{ row }">
          <span style="color: #67c23a">{{ row.unavailable ? '—' : '¥' + row.settledCommission }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="unsettledCommission" label="待结算" width="120">
        <template #default="{ row }">
          <span style="color: #e6a23c">{{ row.unavailable ? '—' : '¥' + row.unsettledCommission }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="availableBalance" label="可提现余额" width="120">
        <template #default="{ row }">
          <span style="color: #f56c6c; font-weight: bold">{{ row.unavailable ? '—' : '¥' + row.availableBalance }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="withdrawnAmount" label="已提现" width="120">
        <template #default="{ row }">
          {{ row.unavailable ? '—' : '¥' + row.withdrawnAmount }}
        </template>
      </el-table-column>
      <el-table-column prop="totalOrders" label="累计有效件数" width="125" />
      <el-table-column prop="totalTeamMembers" label="团队人数" width="100" />
      <el-table-column label="操作" fixed="right" width="150">
        <template #default="{ row }">
          <el-button v-if="row.unavailable" type="warning" link @click="fetchData">未获取，重试</el-button>
          <el-button v-else type="primary" link @click="handleDetail(row)">详情</el-button>
          <el-button v-if="!row.unavailable" type="success" link @click="handleCommission(row)">佣金记录</el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 分页 -->
    <div class="pagination-container">
      <el-pagination v-if="pagination.total > 0"
        v-model:current-page="pagination.page"
        v-model:page-size="pagination.size"
        :page-sizes="[10, 20, 50, 100]"
        :total="pagination.total"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handleSizeChange"
        @current-change="handleCurrentChange"
      />
    </div>
  </div>
</template>

<script setup>
import { useFinanceQuery } from '@/views/account/useFinanceQuery'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { getAccountByAgentId } from '@/api/account'
import { listAgents } from '@/api/agent'
import { memberSearchEmptyText, validateMemberSearch } from '@/utils/searchFeedback'
import { useSearchAutoRestore } from '@/utils/searchAutoRestore'

const router = useRouter()

// 搜索表单
const searchForm = ref({
  memberKey: '',
})

// 分页
const pagination = ref({
  page: 1,
  size: 10,
  total: 0,
})

// 表格数据
const tableData = ref([])
const { loading, queryError, searchFeedback, tableEmptyText, runQuery, invalidSearch } = useFinanceQuery(
  searchForm, pagination, () => { tableData.value = [] }, '会员账户未获取，请重试',
)
const { markSearchApplied: markKeywordSearchApplied } = useSearchAutoRestore(
  () => searchForm.value.memberKey,
  () => handleSearch(),
)

// 搜索
const handleSearch = () => {
  pagination.value.page = 1
  return fetchData()
}

const fetchData = async () => {
  const validation = validateMemberSearch(searchForm.value.memberKey)
  if (!validation.valid) return invalidSearch(validation.message)
  searchForm.value.memberKey = validation.keyword
  markKeywordSearchApplied(validation.keyword)
  searchFeedback.value = ''
  tableEmptyText.value = validation.keyword
    ? memberSearchEmptyText(validation.keyword, '奖金账户')
    : '暂无奖金账户，请先在会员管理中确认会员已进入奖金体系'
  return runQuery(async () => {
    const agentsRes = await listAgents({
      keyword: searchForm.value.memberKey,
      pageNum: pagination.value.page,
      pageSize: pagination.value.size,
    })
    const agents = agentsRes.data?.list
    if (!Array.isArray(agents)) throw new Error('会员列表未获取')
    const accounts = await Promise.all(agents.map(async (agent) => {
      const identity = { agentId: agent.id, memberAccount: agent.memberAccount, agentName: agent.agentName }
      try {
        const { data } = await getAccountByAgentId(agent.id)
        if (!data) throw new Error('账户未获取')
        return { ...data, ...identity, memberAccount: agent.memberAccount || data.memberAccount }
      } catch {
        return { ...identity, unavailable: true }
      }
    }))
    return { accounts, total: agentsRes.data.total ?? accounts.length }
  }, ({ accounts, total }) => {
    tableData.value = accounts
    pagination.value.total = total
    const missing = accounts.filter(row => row.unavailable).length
    if (missing) queryError.value = '本页有 ' + missing + ' 个账户未获取，已保留会员位置，请重试'
  })
}

// 重置
const handleReset = () => {
  searchForm.value = {
    memberKey: '',
  }
  handleSearch()
}

// 详情
const handleDetail = (row) => {
  router.push(`/account/detail/${row.agentId}`)
}

// 佣金记录
const handleCommission = (row) => {
  router.push(`/commission/records?memberAccount=${encodeURIComponent(row.memberAccount || '')}`)
}

// 分页大小变化
const handleSizeChange = (size) => {
  pagination.value.size = size
  pagination.value.page = 1
  fetchData()
}

// 页码变化
const handleCurrentChange = (page) => {
  pagination.value.page = page
  fetchData()
}

onMounted(handleSearch)
</script>

<style scoped>
.search-feedback {
  margin-bottom: 16px;
}
</style>
