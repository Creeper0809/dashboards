import React, { useEffect, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, Text, TextStyle, View } from 'react-native';
import { DataTable } from 'react-native-paper';
import { VictoryAxis, VictoryChart, VictoryLine, VictoryPie, VictoryTheme, VictoryTooltip, VictoryVoronoiContainer } from 'victory';
import ModalPopup, { SuspiciousRow } from '../../components/ModalPopup';
import NetworkPopup from '../../components/NetworkPopup';

const screenWidth = Dimensions.get('window').width;
const screenHeight = Dimensions.get('window').height;
const timelineLabel = ["동결", "의심", "정상"];

// KPI Card 컴포넌트
interface KpiCardProps {
  label: string;
  value: number;
}
const KpiCard = ({ label, value }: KpiCardProps) => (
  <View style={styles.kpiCard}>
    <Text style={styles.kpiLabel}>{label}</Text>
    <Text style={styles.kpiValue}>{value.toLocaleString()}</Text>
  </View>
);

// 차트 테마
const chartTheme = {
  ...VictoryTheme.material,
  axis: {
    style: {
      axis: { stroke: '#A9A9A9' },
      grid: { stroke: '#4A4A4A', strokeDasharray: '3, 5' },
      ticks: { stroke: '#A9A9A9' },
      tickLabels: { fill: '#E0E0E0', fontSize: 10 },
    },
  },
};

// 문자열을 숫자 시드로 변환
const stringToSeed = (str: string): number => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) & 0xFFFFFFFF;
  }
  return hash;
};

// LCG 난수 생성기
const createRNG = (seed: number) => {
  let state = seed;
  const a = 1664525;
  const c = 1013904223;
  const m = 2 ** 32;

  return () => {
    state = (a * state + c) % m;
    return (state >>> 0) / m; // 0~1 사이 값
  };
};

// 계좌번호 생성
const generateAccountNumber = (senderId: string) => {
  const rng = createRNG(stringToSeed('fixedSeed123' + senderId));
  let num = '';
  for (let i = 0; i < 14; i++) {
    num += Math.floor(rng() * 10);
  }
  return num;
};

// API 데이터 처리
interface Transaction {
  tx_id: number;
  event_time: string;
  risk: { score: number; label: string; model_prob: number; rule_score: number };
  explanation: { reason: string; history: string };
  network: { nodes: { id: string; type: string; conc?: number }[]; edges: { source: string; target: string; type: string; amount?: number }[] };
}

const processApiData = (transactions: Transaction[]) => {
  // KPI 데이터
  const totalTransactions = transactions.length;
  const suspiciousTransactions = transactions.filter(t => t.risk.label === '의심').length;
  const freezeCandidates = transactions.filter(t => t.risk.model_prob >= 60).length; // 변경: >=60
  const completedCases = transactions.filter(t => t.risk.label === '정상' && t.risk.model_prob < 60).length; // 변경: <60

  // 거래소 집중도
  const exchangeMap = new Map<string, number[]>();
  transactions.forEach(t => {
    const exchangeNode = t.network.nodes.find(n => n.type === '거래소');
    if (exchangeNode && exchangeNode.conc) {
      const concs = exchangeMap.get(exchangeNode.id) || [];
      concs.push(exchangeNode.conc);
      exchangeMap.set(exchangeNode.id, concs);
    }
  });
  const exchangeConcentrationData = Array.from(exchangeMap.entries()).map(([exchange, concs]) => ({
    x: exchange.charAt(0).toUpperCase() + exchange.slice(1),
    y: Number((concs.reduce((sum, c) => sum + c, 0) / concs.length * 100).toFixed(2)),
  }));
  const totalConc = exchangeConcentrationData.reduce((sum, d) => sum + d.y, 0);
  exchangeConcentrationData.forEach(d => {
    d.y = totalConc ? Number((d.y / totalConc * 100).toFixed(2)) : 0;
  });

  // 거래 흐름
  const flowData = [
    { x: '조사', y: totalTransactions ? Number(((suspiciousTransactions + freezeCandidates) / totalTransactions * 100).toFixed(2)) : 0 },
    { x: '완료', y: totalTransactions ? Number((completedCases / totalTransactions * 100).toFixed(2)) : 0 },
  ];

  // 타임라인 데이터 (시간별 처리 개수)
  const timeSlots = ['8:00', '9:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00'];
  const timelineData = timeSlots.map(time => ({
    x: time,
    y: time === '8:00' ? 1 : time === '9:00' ? 1 : 0,
  }));
  const timelineSuspiciousData = timeSlots.map(time => ({
    x: time,
    y: 0, // 의심 거래 없음
  }));
  const timelineFreezeData = timeSlots.map(time => ({
    x: time,
    y: time === '8:00' ? 1 : time === '9:00' ? 1 : 0,
  }));

  // 의심 거래 목록
  const suspiciousTableData: SuspiciousRow[] = transactions
    .filter(t => t.risk.model_prob >= 60)
    .map(t => ({
      id: `TX${t.tx_id.toString().padStart(3, '0')}`,
      sender: generateAccountNumber(t.network.nodes.find(n => n.type === '송금자')?.id || ''),
      amount: Math.round(t.network.edges.find(e => e.type === '송금')?.amount || 0),
      riskScore: t.risk.model_prob,
      status: t.risk.model_prob >= 80 ? '동결' : '의심',
    }));

  return {
    kpiData: { totalTransactions, suspiciousTransactions, freezeCandidates, completedCases },
    exchangeConcentrationData,
    flowData,
    timelineData,
    timelineSuspiciousData,
    timelineFreezeData,
    suspiciousTableData,
  };
};

export default function TabOneScreen() {
  const [apiData, setApiData] = useState<Transaction[]>([]);
  const { kpiData, exchangeConcentrationData, flowData, timelineData, timelineSuspiciousData, timelineFreezeData, suspiciousTableData } =
    processApiData(apiData);

  const [topChartSize, setTopChartSize] = useState({ width: 0, height: 0 });
  const [bottomChartSize, setBottomChartSize] = useState({ width: 0, height: 0 });
  const [allPopups, setAllPopups] = useState<{ id: string; type: 'modal' | 'network'; visible: boolean; zIndex: number; rowData: SuspiciousRow }[]>([]);

  // WebSocket 상태
  const [ws, setWs] = useState<WebSocket | null>(null);

  useEffect(() => {
    // 초기 데이터 로드
    const fetchInitialData = async () => {
      try {
        const response = await fetch('http://localhost:8003/api/v1/transactions/frauddetections');
        const data = await response.json();
        setApiData(data);
      } catch (error) {
        console.error('초기 데이터 로드 오류:', error);
      }
    };

    // WebSocket 연결
    const websocket = new WebSocket('ws://localhost:8003/api/v1/transactions/ws'); // 로컬 엔드포인트
    setWs(websocket);

    websocket.onopen = () => {
      console.log('WebSocket 연결 성공');
    };

    websocket.onmessage = (event) => {
      try {
        const newData = JSON.parse(event.data);
        console.log('WebSocket 데이터 수신:', newData);
        setApiData((prevData) => [...prevData, newData]);
      } catch (error) {
        console.error('WebSocket 데이터 파싱 오류:', error);
      }
    };

    websocket.onerror = (error) => {
      console.error('WebSocket 오류:', error);
    };

    websocket.onclose = () => {
      console.log('WebSocket 연결 끊김, 재연결 시도 중...');
      setTimeout(() => {
        setWs(new WebSocket('ws://localhost:8003/api/v1/transcations/ws')); // 재연결 시도
      }, 5000);
    };

    fetchInitialData();

    return () => {
      if (ws) ws.close();
    };
  }, []);

  const getStatusStyle = (status: '의심' | '동결' | string): TextStyle => {
    switch (status) {
      case '의심': return { color: '#FFA500', fontWeight: 'bold' };
      case '동결': return { color: '#FF6347', fontWeight: 'bold' };
      default: return { color: '#E0E0E0' };
    }
  };

  const handleRowPress = (row: SuspiciousRow) => {
    const existingPopup = allPopups.find((popup) => popup.id === row.id && popup.type === 'modal');
    if (existingPopup) {
      const maxZIndex = Math.max(...allPopups.map(p => p.zIndex), 0) + 10;
      const updatedPopups = allPopups.map((popup) =>
        popup.id === row.id && popup.type === 'modal' ? { ...popup, zIndex: maxZIndex, visible: true } : popup
      );
      setAllPopups(updatedPopups);
    } else {
      const newZIndex = (Math.max(...allPopups.map(p => p.zIndex), 0) + 10) || 1000;
      setAllPopups([...allPopups, { id: row.id, type: 'modal', visible: true, zIndex: newZIndex, rowData: row }]);
    }
  };

  const handleCloseModal = (rowId: string) => {
    const updatedPopups = allPopups.map((popup) =>
      popup.id === rowId && popup.type === 'modal' ? { ...popup, visible: false } : popup
    );
    setAllPopups(updatedPopups);
  };

  const handleCloseNetwork = (rowId: string) => {
    const updatedPopups = allPopups.map((popup) =>
      popup.id === rowId && popup.type === 'network' ? { ...popup, visible: false } : popup
    );
    setAllPopups(updatedPopups);
  };

  const handlePopupInteraction = (rowId: string) => {
    const maxZIndex = Math.max(...allPopups.map(p => p.zIndex), 0) + 10;
    const updatedPopups = allPopups.map((popup) =>
      popup.id === rowId && popup.type === 'modal' ? { ...popup, zIndex: maxZIndex } : popup
    );
    setAllPopups(updatedPopups);
  };

  const handleNetworkPopupInteraction = (rowId: string) => {
    const maxZIndex = Math.max(...allPopups.map(p => p.zIndex), 0) + 10;
    const updatedPopups = allPopups.map((popup) =>
      popup.id === rowId && popup.type === 'network' ? { ...popup, zIndex: maxZIndex } : popup
    );
    setAllPopups(updatedPopups);
  };

  const handleGraphClick = (rowId: string) => {
    console.log('그래프 클릭, 네트워크 팝업 열기:', rowId);
    const existingNetworkPopup = allPopups.find((popup) => popup.id === rowId && popup.type === 'network');
    const txId = parseInt(rowId.replace('TX', ''), 10);
    const transaction = apiData.find(t => t.tx_id === txId);
    if (existingNetworkPopup) {
      const maxZIndex = Math.max(...allPopups.map(p => p.zIndex), 0) + 10;
      const updatedPopups = allPopups.map((popup) =>
        popup.id === rowId && popup.type === 'network' ? { ...popup, zIndex: maxZIndex, visible: true } : popup
      );
      setAllPopups(updatedPopups);
    } else {
      const newZIndex = (Math.max(...allPopups.map(p => p.zIndex), 0) + 10) || 1010;
      const selectedRow = suspiciousTableData.find(row => row.id === rowId);
      if (selectedRow && transaction) {
        setAllPopups([...allPopups, { id: rowId, type: 'network', visible: true, zIndex: newZIndex, rowData: selectedRow }]);
      }
    }
  };

  const timelineDatasets = [timelineFreezeData, timelineSuspiciousData, timelineData];
  const lineStyles = [
    { stroke: '#FF6347', strokeWidth: 2 },
    { stroke: '#FFA500', strokeWidth: 2 },
    { stroke: '#FFD700', strokeWidth: 2 },
  ];

  return (
    <View style={styles.container}>
      {/* 헤더 섹션 */}
      <View style={styles.headerSection}>
        <View style={styles.kpiRow}>
          <KpiCard label="총 거래 건수" value={kpiData.totalTransactions} />
          <KpiCard label="의심 거래 수" value={kpiData.suspiciousTransactions} />
          <KpiCard label="동결 후보" value={kpiData.freezeCandidates} />
          <KpiCard label="처리 완료" value={kpiData.completedCases} />
        </View>
      </View>
      {/* 메인 섹션 */}
      <View style={styles.mainSection}>
        <View style={styles.leftSection}>
          <View style={styles.chartRow}>
            <View style={styles.chartCard} onLayout={(e) => setTopChartSize(e.nativeEvent.layout)}>
              <Text style={styles.cardLabel}>거래소 집중도</Text>
              {topChartSize.width > 0 && (
                <VictoryPie
                  data={exchangeConcentrationData.length > 0 ? exchangeConcentrationData : [{ x: '없음', y: 100 }]}
                  width={topChartSize.width}
                  height={topChartSize.height}
                  padding={{ top: 30, bottom: 30, left: 60, right: 60 }}
                  colorScale={['#FFD700', '#6E6E6E']}
                  labelComponent={<VictoryTooltip cornerRadius={4} flyoutStyle={{ fill: '#333', stroke: '#fff', strokeWidth: 1 }} style={{ fill: 'white', fontSize: 12 }} constrainToVisibleArea />}
                  labels={({ datum }) => `${datum.x}: ${datum.y}%`}
                  events={[{
                    target: 'data',
                    eventHandlers: {
                      onTouchStart: () => [
                        { target: 'data', mutation: (props) => ({ style: { ...props.style, stroke: '#fff', strokeWidth: 3, zIndex: 10 } }) },
                        { target: 'labels', mutation: () => ({ active: true }) },
                      ],
                      onTouchEnd: () => [
                        { target: 'data', mutation: () => null },
                        { target: 'labels', mutation: () => ({ active: false }) },
                      ],
                      onMouseOver: () => [
                        { target: 'data', mutation: (props) => ({ style: { ...props.style, stroke: '#fff', strokeWidth: 3, zIndex: 10 } }) },
                        { target: 'labels', mutation: () => ({ active: true }) },
                      ],
                      onMouseOut: () => [
                        { target: 'data', mutation: () => null },
                        { target: 'labels', mutation: () => ({ active: false }) },
                      ],
                    },
                  }]}
                />
              )}
            </View>
            <View style={styles.chartCard}>
              <Text style={styles.cardLabel}>거래 흐름</Text>
              {topChartSize.width > 0 && (
                <VictoryPie
                  data={flowData.every(d => d.y === 0) ? [{ x: '없음', y: 100 }] : flowData}
                  width={topChartSize.width}
                  height={topChartSize.height}
                  padding={{ top: 30, bottom: 30, left: 60, right: 60 }}
                  innerRadius={60}
                  colorScale={['#FFD700', '#6E6E6E']}
                  labelComponent={<VictoryTooltip cornerRadius={4} flyoutStyle={{ fill: '#333', stroke: '#fff', strokeWidth: 1 }} style={{ fill: 'white', fontSize: 12 }} constrainToVisibleArea />}
                  labels={({ datum }) => `${datum.x}: ${datum.y}%`}
                  events={[{
                    target: 'data',
                    eventHandlers: {
                      onTouchStart: () => [
                        { target: 'data', mutation: (props) => ({ style: { ...props.style, stroke: '#fff', strokeWidth: 3, zIndex: 10 } }) },
                        { target: 'labels', mutation: () => ({ active: true }) },
                      ],
                      onTouchEnd: () => [
                        { target: 'data', mutation: () => null },
                        { target: 'labels', mutation: () => ({ active: false }) },
                      ],
                      onMouseOver: () => [
                        { target: 'data', mutation: (props) => ({ style: { ...props.style, stroke: '#fff', strokeWidth: 3, zIndex: 10 } }) },
                        { target: 'labels', mutation: () => ({ active: true }) },
                      ],
                      onMouseOut: () => [
                        { target: 'data', mutation: () => null },
                        { target: 'labels', mutation: () => ({ active: false }) },
                      ],
                    },
                  }]}
                />
              )}
            </View>
          </View>
          <View style={styles.chartCard} onLayout={(e) => setBottomChartSize(e.nativeEvent.layout)}>
            <Text style={styles.cardLabel}>거래 패턴 타임라인</Text>
            {bottomChartSize.width > 0 && (
              <VictoryChart
                width={bottomChartSize.width}
                height={bottomChartSize.height}
                theme={chartTheme}
                padding={{ top: 30, bottom: 50, left: 50, right: 30 }}
                domainPadding={{ x: 10 }}
                containerComponent={
                  <VictoryVoronoiContainer
                    voronoiDimension="x"
                    labelComponent={<VictoryTooltip cornerRadius={4} flyoutStyle={{ fill: '#333', stroke: '#fff', strokeWidth: 1 }} style={{ fill: 'white', fontSize: 12 }} constrainToVisibleArea />}
                  />
                }
              >
                <VictoryAxis
                  style={{ tickLabels: { angle: -45, textAnchor: 'end', fontSize: 8 } }}
                />
                <VictoryAxis dependentAxis />
                {timelineDatasets.map((data, idx) => (
                  <VictoryLine
                    key={idx}
                    name={timelineLabel[idx].toLowerCase()}
                    data={data}
                    style={{ data: lineStyles[idx] }}
                    labels={({ datum }) => `${timelineLabel[idx]}: ${datum.y}`}
                    labelComponent={<VictoryTooltip cornerRadius={4} flyoutStyle={{ fill: '#333', stroke: '#fff', strokeWidth: 1 }} style={{ fill: 'white', fontSize: 12 }} constrainToVisibleArea />}
                    events={[{
                      target: 'data',
                      eventHandlers: {
                        onTouchStart: () => [
                          { target: 'data', mutation: (props) => ({ style: { ...props.style, strokeWidth: 4 } }) },
                          { target: 'labels', mutation: () => ({ active: true }) },
                        ],
                        onTouchEnd: () => [
                          { target: 'data', mutation: () => null },
                          { target: 'labels', mutation: () => ({ active: false }) },
                        ],
                        onMouseOver: () => [
                          { target: 'data', mutation: (props) => ({ style: { ...props.style, strokeWidth: 4 } }) },
                          { target: 'labels', mutation: () => ({ active: true }) },
                        ],
                        onMouseOut: () => [
                          { target: 'data', mutation: () => null },
                          { target: 'labels', mutation: () => ({ active: false }) },
                        ],
                      },
                    }]}
                  />
                ))}
              </VictoryChart>
            )}
          </View>
        </View>
        <View style={styles.rightSection}>
          <View style={styles.tableCard}>
            <Text style={styles.cardLabel}>최근 의심 거래 목록</Text>
            <ScrollView>
              <DataTable>
                <DataTable.Header style={styles.tableHeader}>
                  <DataTable.Title><Text style={styles.tableHeaderText}>ID</Text></DataTable.Title>
                  <DataTable.Title><Text style={styles.tableHeaderText}>수취자</Text></DataTable.Title>
                  <DataTable.Title numeric><Text style={styles.tableHeaderText}>금액</Text></DataTable.Title>
                  <DataTable.Title numeric><Text style={styles.tableHeaderText}>위험도</Text></DataTable.Title>
                  <DataTable.Title><Text style={styles.tableHeaderText}>상태</Text></DataTable.Title>
                </DataTable.Header>
                {suspiciousTableData.map((row) => (
                  <DataTable.Row
                    key={row.id}
                    style={styles.tableRow}
                    onPress={(e) => {
                      e.stopPropagation();
                      console.log('handleRowPress 호출, row:', row.id);
                      handleRowPress(row);
                    }}
                  >
                    <DataTable.Cell><Text style={styles.tableCellText}>{row.id}</Text></DataTable.Cell>
                    <DataTable.Cell><Text style={styles.tableCellText}>{row.sender}</Text></DataTable.Cell>
                    <DataTable.Cell numeric><Text style={styles.tableCellText}>{row.amount.toLocaleString()}</Text></DataTable.Cell>
                    <DataTable.Cell numeric><Text style={styles.tableCellText}>{row.riskScore}</Text></DataTable.Cell>
                    <DataTable.Cell><Text style={[styles.tableCellText, getStatusStyle(row.status)]}>{row.status}</Text></DataTable.Cell>
                  </DataTable.Row>
                ))}
              </DataTable>
            </ScrollView>
          </View>
        </View>
      </View>
      {/* 다중 거래 세부 정보 팝업 */}
      {allPopups.filter(p => p.type === 'modal').map((popup) => (
        <ModalPopup
          key={popup.id}
          visible={popup.visible}
          rowData={popup.rowData}
          transaction={apiData.find(t => t.tx_id === parseInt(popup.id.replace('TX', ''), 10))}
          onClose={handleCloseModal}
          onInteraction={handlePopupInteraction}
          onGraphClick={handleGraphClick}
          zIndex={popup.zIndex}
        />
      ))}
      {/* 다중 네트워크 팝업 */}
      {allPopups.filter(p => p.type === 'network').map((popup) => (
        <NetworkPopup
          key={popup.id}
          visible={popup.visible}
          rowData={popup.rowData}
          transaction={apiData.find(t => t.tx_id === parseInt(popup.id.replace('TX', ''), 10))}
          onClose={handleCloseNetwork}
          onInteraction={handleNetworkPopupInteraction}
          zIndex={popup.zIndex}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1E1E1E',
  },
  headerSection: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#4A4A4A',
  },
  mainSection: {
    flex: 1,
    flexDirection: 'row',
  },
  leftSection: {
    flex: 7,
    padding: 8,
    gap: 8,
  },
  rightSection: {
    flex: 3,
    padding: 8,
  },
  chartRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  chartCard: {
    flex: 1,
    backgroundColor: '#2E2E2E',
    borderRadius: 12,
    padding: 12,
    elevation: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardLabel: {
    color: '#E0E0E0',
    fontSize: 16,
    fontWeight: '600',
    position: 'absolute',
    top: 12,
    left: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 16,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: '#FFD700',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  kpiLabel: {
    color: '#333333',
    fontSize: 14,
    marginBottom: 4,
    fontWeight: '500',
  },
  kpiValue: {
    color: '#1E1E1E',
    fontSize: 20,
    fontWeight: 'bold',
  },
  tableCard: {
    backgroundColor: '#2E2E2E',
    borderRadius: 12,
    padding: 12,
    flex: 1,
    elevation: 8,
  },
  tableHeader: {
    backgroundColor: '#3A3A2E',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  tableHeaderText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  tableRow: {
    borderBottomWidth: 1,
    borderBottomColor: '#3A3A3A',
  },
  tableCellText: {
    color: '#E0E0E0',
    fontSize: 12,
  },
});