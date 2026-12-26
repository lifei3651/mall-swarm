import { ref, watch } from 'vue'

// 筛选条件和分页下的数据必须来自同一次查询，旧请求无权覆盖结果或结束加载。
export function useFinanceQuery(filters, pagination, clear, failureText) {
  let version = 0
  const loading = ref(false)
  const queryError = ref('')
  const searchFeedback = ref('')
  const tableEmptyText = ref('请查询')
  const invalidate = () => {
    ++version
    loading.value = false
    queryError.value = ''
    searchFeedback.value = ''
    pagination.value.total = 0
    clear()
  }
  watch(filters, () => {
    invalidate()
    pagination.value.page = 1
    tableEmptyText.value = '条件已更改，请重新查询'
  }, { deep: true, flush: 'sync' })

  const runQuery = async (read, apply) => {
    invalidate()
    const request = version
    loading.value = true
    try {
      const result = await read()
      if (version === request) apply(result)
    } catch (error) {
      if (version !== request) return
      invalidate()
      queryError.value = typeof failureText === 'function' ? failureText(error) : failureText
      tableEmptyText.value = '未获取查询结果'
    } finally {
      if (version === request) loading.value = false
    }
  }

  const invalidSearch = (message) => {
    invalidate()
    pagination.value.page = 1
    searchFeedback.value = message
    tableEmptyText.value = '请修改搜索内容后重新查询'
  }
  return { loading, queryError, searchFeedback, tableEmptyText, runQuery, invalidSearch }
}
